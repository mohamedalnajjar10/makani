import {
  BadRequestException, Controller, Delete, Header, HttpCode, Inject, Module, Param, Patch, Post, Get, Query, Req,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import {createHash, timingSafeEqual} from 'node:crypto';
import {ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {ForbiddenError, subject} from '@casl/ability';
import {sharedPool} from '../../database.mjs';
import {deleteAccount} from './deletion.mjs';
import {z} from 'zod';
import {accountProfileInput, accountResponse, idempotencyKey, listerUpgradeInput, loginInput, oauthChallengeInput, oauthChallengeResponse, oauthInput,
  phoneChallengeInput, phoneChallengeResponse, phoneVerificationInput, refreshInput, registrationInput, sessionList, sessionResponse,
  whatsappWebhookQuery} from '@makani/validation';
import {authenticate, identityKey, issueAccess} from './access.mjs';
import {defineAbilityFor} from './ability.mjs';
import {Accounts} from './accounts.mjs';
import {problemSchema} from './problems.mjs';
import {Sessions} from './sessions.mjs';
import {SessionManagement} from './session-management.mjs';
import {PhoneVerification} from './phone.mjs';
import {OAuth} from './oauth.mjs';
import {
  extractWhatsappStatuses, requireOtpDelivery, verifyWhatsappWebhookSignature,
} from './otp-providers.mjs';
import {recordWhatsappDeliveryStatus} from './otp-delivery.mjs';
import {IdentityThrottle, resolveClientIp} from './throttle.mjs';

const anonymous = defineAbilityFor(null);

class IdentityDatabase {
  pool = sharedPool;
}

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new BadRequestException();
  return parsed.data;
}

/** @param {import('pg').QueryResultRow} account */
function publicAccount(account) {
  return accountResponse.parse({id: account.id, fullName: account.full_name,
    role: account.role, phoneVerified: Boolean(account.phone_verified_at)});
}

/** @param {import('pg').QueryResultRow} account @param {{familyId: string, refreshToken: string}} session */
async function publicSession(account, session) {
  return sessionResponse.parse({accessToken: await issueAccess(account, session.familyId), refreshToken: session.refreshToken});
}

/** @typedef {{ip: string, headers: Record<string, string | undefined>, body: unknown, rawBody?: Buffer}} Request */

class IdentityController {
  /** @param {IdentityDatabase} database @param {IdentityThrottle} throttle */
  constructor(database, throttle) {
    this.database = database;
    this.throttle = throttle;
    this.sessions = new Sessions(database.pool);
    this.accounts = new Accounts(database.pool, this.sessions);
    this.phone = new PhoneVerification(database.pool);
    this.oauth = new OAuth(database.pool, this.sessions, throttle.redis);
    this.sessionManagement = new SessionManagement(database.pool);
  }

  /** @param {Request} request */
  async register(request) {
    await this.allow(request, 'register', 5);
    return publicAccount(await this.accounts.register(parse(registrationInput, request.body),
      parse(idempotencyKey, request.headers['idempotency-key']), identityKey()));
  }

  /** @param {Request} request */
  async login(request) {
    await this.allow(request, 'login', 10);
    identityKey();
    const input = parse(loginInput, request.body);
    await this.throttle.check('login-account', input.email.toLowerCase(), 10, 900);
    const result = await this.accounts.login(input);
    return publicSession(result.account, result.session);
  }

  /** @param {Request} request */
  async refresh(request) {
    await this.allow(request, 'refresh', 60);
    identityKey();
    const result = await this.sessions.refresh(parse(refreshInput, request.body).refreshToken);
    if (!result) throw new UnauthorizedException();
    return publicSession(result.account, result.session);
  }

  /** @param {Request} request */
  async logout(request) {
    await this.allow(request, 'logout', 60);
    await this.sessions.logout(parse(refreshInput, request.body).refreshToken);
  }

  /** @param {Request} request */
  async me(request) {
    const account = await authenticate(request.headers.authorization, this.database.pool);
    ForbiddenError.from(defineAbilityFor(account)).throwUnlessCan('read', subject('User', {id: account.id}));
    return publicAccount(account);
  }

  /** @param {Request} request */
  async updateMe(request) {
    const account = await authenticate(request.headers.authorization, this.database.pool);
    ForbiddenError.from(defineAbilityFor(account)).throwUnlessCan('update', subject('User', {id: account.id}), 'fullName');
    const {fullName} = parse(accountProfileInput, request.body);
    return publicAccount(await this.accounts.updateProfile(account, fullName));
  }

  /** @param {Request} request */
  async deleteMe(request) {
    const account=await authenticate(request.headers.authorization,this.database.pool);
    ForbiddenError.from(defineAbilityFor(account)).throwUnlessCan('delete',subject('User',{id:account.id}));
    await deleteAccount(this.database.pool,account.id);
  }

  /** @param {Request} request */
  async requestPhone(request) {
    const account = await this.ownAccount(request);
    const input = parse(phoneChallengeInput, request.body);
    const clientIp = resolveClientIp(request);
    await this.throttle.check('otp-ip', clientIp, 10, 3600);
    await this.throttle.check('otp-account-hour', account.id, 5, 3600);
    // Verify human challenge BEFORE consuming victim phone/prefix quotas (prevents quota-exhaustion DoS).
    const delivery = await requireOtpDelivery(input.turnstile);
    await this.throttle.check('otp-prefix-hour', input.phone.slice(0, 7), 20, 3600);
    await this.throttle.check('otp-phone-hour', input.phone, 5, 3600);
    await this.throttle.check('otp-phone-minute', input.phone, 1);
    return phoneChallengeResponse.parse(await this.phone.request(account, input.phone, delivery));
  }

  /** @param {Request & {query: unknown}} request */
  verifyWhatsappWebhook(request) {
    ForbiddenError.from(anonymous).throwUnlessCan('verify', 'WhatsappWebhook');
    const query = parse(whatsappWebhookQuery, request.query);
    const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    if (!expected) throw new ServiceUnavailableException();
    const digest = (/** @type {string} */ value) => createHash('sha256').update(value).digest();
    if (!timingSafeEqual(digest(expected), digest(query['hub.verify_token']))) throw new UnauthorizedException();
    return query['hub.challenge'];
  }

  /** @param {Request} request */
  async whatsappWebhook(request) {
    ForbiddenError.from(anonymous).throwUnlessCan('update', 'OtpDelivery');
    const raw = request.rawBody ?? (request.body ? Buffer.from(JSON.stringify(request.body)) : undefined);
    verifyWhatsappWebhookSignature(raw, request.headers['x-hub-signature-256']);
    for (const status of extractWhatsappStatuses(request.body)) {
      await recordWhatsappDeliveryStatus(this.database.pool, status);
    }
  }

  /** @param {Request} request */
  async verifyPhone(request) {
    const account = await this.ownAccount(request);
    await this.throttle.check('otp-verify', account.id, 20);
    const {challengeId, code} = parse(phoneVerificationInput, request.body);
    return publicAccount(await this.phone.verify(account, challengeId, code));
  }

  /** @param {Request} request */
  async upgrade(request) {
    const account = await this.ownAccount(request);
    const rawKey = request.headers['idempotency-key'];
    const key = rawKey !== undefined ? parse(idempotencyKey, rawKey) : undefined;
    return publicAccount(await this.phone.upgrade(account, parse(listerUpgradeInput, request.body).listerType, key, identityKey()));
  }

  /** @param {Request} request */
  async oauthChallenge(request) {
    await this.allow(request, 'login', 10);
    parse(oauthChallengeInput, request.body);
    return oauthChallengeResponse.parse(await this.oauth.challenge());
  }

  /** @param {Request} request */
  async google(request) {
    await this.allow(request, 'login', 10);
    identityKey();
    const {session, account} = await this.oauth.signIn(parse(oauthInput, request.body));
    return publicSession(account, session);
  }

  /** @param {Request} request */
  async ownAccount(request) {
    const account = await authenticate(request.headers.authorization, this.database.pool);
    ForbiddenError.from(defineAbilityFor(account)).throwUnlessCan('update', subject('User', {id: account.id}));
    return account;
  }

  /** @param {Request} request @param {string | undefined} cursor */
  async listSessions(request, cursor) {
    const account = await this.ownAccount(request);
    return this.sessionManagement.list(account.id, cursor);
  }

  /** @param {Request} request @param {string} id */
  async revokeSession(request, id) {
    const account = await this.ownAccount(request);
    await this.sessionManagement.revoke(account, id);
  }

  /** @param {Request} request */
  async logoutAll(request) {
    const account = await this.ownAccount(request);
    await this.sessionManagement.revokeAll(account);
  }

  /** @param {Request} request @param {string} action @param {number} limit */
  async allow(request, action, limit) {
    ForbiddenError.from(anonymous).throwUnlessCan(action, 'Session');
    await this.throttle.check(action, resolveClientIp(request), limit);
  }
}

Controller('v1')(IdentityController);
Inject(IdentityDatabase)(IdentityController, undefined, 0);
Inject(IdentityThrottle)(IdentityController, undefined, 1);

/** @param {z.ZodType} value @param {'input' | 'output'} io */
function schema(value, io) {
  const {$schema, ...body} = z.toJSONSchema(value, {target: 'openapi-3.0', io});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (body);
}

/**
 * @param {keyof IdentityController} method
 * @param {number} status
 * @param {z.ZodType} [body]
 * @param {z.ZodType} [output]
 * @param {string} [path]
 * @param {'GET' | 'POST' | 'PATCH' | 'DELETE'} [verb]
 * @param {number[]} [problemStatuses]
 */
function route(method, status, body, output, path = body ? `auth/${method}` : method, verb = body ? 'POST' : 'GET', problemStatuses = [400, 401, 429]) {
  const prototype = IdentityController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, method);
  if (!descriptor) throw new Error('Missing identity handler');
  const mapping = {GET: Get, POST: Post, PATCH: Patch, DELETE: Delete}[verb](path);
  mapping(prototype, method, descriptor);
  Req()(prototype, method, 0);
  HttpCode(status)(prototype, method, descriptor);
  Header('Cache-Control', 'no-store')(prototype, method, descriptor);
  ApiOperation({operationId: method === 'me' ? 'getMe' : method})(prototype, method, descriptor);
  if (method === 'verifyWhatsappWebhook') {
    Header('Content-Type', 'text/plain; charset=utf-8')(prototype, method, descriptor);
    ApiResponse({status, content: {'text/plain': {schema: schema(whatsappWebhookQuery.shape['hub.challenge'], 'output')}}})(prototype, method, descriptor);
    for (const [name, validator] of Object.entries(whatsappWebhookQuery.shape)) {
      ApiQuery({name, required: true, schema: schema(validator, 'input')})(prototype, method, descriptor);
    }
  } else {
    ApiResponse({status, ...(output && {schema: schema(output, 'output')})})(prototype, method, descriptor);
  }
  for (const problemStatus of problemStatuses) {
    ApiResponse({status: problemStatus, content: {'application/problem+json': {schema: problemSchema}}})(prototype, method, descriptor);
  }
  if (body) ApiBody({schema: schema(body, 'input')})(prototype, method, descriptor);
  if (method === 'register') ApiHeader({name: 'Idempotency-Key', required: true})(prototype, method, descriptor);
  if (method === 'upgrade') ApiHeader({name: 'Idempotency-Key', required: false})(prototype, method, descriptor);
  if (method === 'listSessions') {
    Query('cursor')(prototype, method, 1);
    ApiQuery({name: 'cursor', type: String, required: false})(prototype, method, descriptor);
  }
  if (method === 'revokeSession') {
    Param('id')(prototype, method, 1);
    ApiParam({name: 'id', type: String})(prototype, method, descriptor);
  }
}

route('register', 201, registrationInput, accountResponse, undefined, 'POST', [400, 409, 429]);
route('login', 200, loginInput, sessionResponse, undefined, 'POST', [400, 401, 429]);
route('refresh', 200, refreshInput, sessionResponse, undefined, 'POST', [400, 401, 429]);
route('logout', 204, refreshInput, undefined, undefined, 'POST', [400, 429]);
route('me', 200, undefined, accountResponse, undefined, 'GET', [401]);
route('updateMe', 200, accountProfileInput, accountResponse, 'me', 'PATCH', [400, 401, 403]);
route('deleteMe', 204, undefined, undefined, 'me', 'DELETE', [401,403]);
route('requestPhone', 202, phoneChallengeInput, phoneChallengeResponse, 'auth/otp/request', 'POST', [400, 401, 429, 503]);
route('verifyPhone', 200, phoneVerificationInput, accountResponse, 'auth/otp/verify', 'POST', [400, 401, 404, 409, 429]);
route('upgrade', 200, listerUpgradeInput, accountResponse, 'me/upgrade-to-lister', 'POST', [400, 401, 409]);
route('oauthChallenge', 200, oauthChallengeInput, oauthChallengeResponse, 'auth/oauth/challenge', 'POST', [400, 429, 503]);
route('google', 200, oauthInput, sessionResponse, 'auth/oauth/google', 'POST', [400, 401, 409, 429, 503]);
route('listSessions', 200, undefined, sessionList, 'me/sessions', 'GET', [400, 401]);
route('revokeSession', 204, undefined, undefined, 'me/sessions/:id', 'DELETE', [401, 404]);
route('logoutAll', 204, undefined, undefined, 'auth/logout-all', 'POST', [401]);
route('whatsappWebhook', 204, undefined, undefined, 'webhooks/whatsapp', 'POST', [401, 503]);
route('verifyWhatsappWebhook', 200, undefined, undefined, 'webhooks/whatsapp', 'GET', [400, 401, 503]);

export class IdentityModule {}
Module({controllers: [IdentityController], providers: [IdentityDatabase, IdentityThrottle], exports: [IdentityThrottle]})(IdentityModule);
