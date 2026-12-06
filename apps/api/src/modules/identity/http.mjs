import {
  BadRequestException, Controller, Header, HttpCode, Inject, Module, Post, Get, Req, ServiceUnavailableException,
  UnauthorizedException, UseFilters,
} from '@nestjs/common';
import {ApiBody, ApiHeader, ApiOperation, ApiResponse} from '@nestjs/swagger';
import {createMongoAbility, ForbiddenError, subject} from '@casl/ability';
import pg from 'pg';
import {z} from 'zod';
import {accountResponse, idempotencyKey, listerUpgradeInput, loginInput, oauthChallengeInput, oauthChallengeResponse, oauthInput,
  phoneChallengeInput, phoneChallengeResponse, phoneVerificationInput, refreshInput, registrationInput, sessionResponse} from '@makani/validation';
import {authenticate, identityKey, issueAccess} from './access.mjs';
import {Accounts} from './accounts.mjs';
import {IdentityProblems} from './problems.mjs';
import {Sessions} from './sessions.mjs';
import {PhoneVerification} from './phone.mjs';
import {OAuth} from './oauth.mjs';
import {IdentityThrottle} from './throttle.mjs';

const anonymous = createMongoAbility([{action: ['register', 'login', 'refresh', 'logout'], subject: 'Session'}]);

class IdentityDatabase {
  pool = new pg.Pool({connectionString: process.env.DATABASE_URL ||
    'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});

  async onModuleDestroy() { await this.pool.end(); }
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

/** @typedef {{ip: string, headers: Record<string, string | undefined>, body: unknown}} Request */

class IdentityController {
  /** @param {IdentityDatabase} database @param {IdentityThrottle} throttle */
  constructor(database, throttle) {
    this.database = database;
    this.throttle = throttle;
    this.sessions = new Sessions(database.pool);
    this.accounts = new Accounts(database.pool, this.sessions);
    this.phone = new PhoneVerification(database.pool);
    this.oauth = new OAuth(database.pool, this.sessions, throttle.redis);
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
    const result = await this.accounts.login(parse(loginInput, request.body));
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
    const ability = createMongoAbility([{action: 'read', subject: 'User', conditions: {id: account.id}}]);
    ForbiddenError.from(ability).throwUnlessCan('read', subject('User', {id: account.id}));
    return publicAccount(account);
  }

  /** @param {Request} request */
  async requestPhone(request) {
    if (process.env.NODE_ENV === 'production' || process.env.OTP_LOCAL_ENABLED !== '1') throw new ServiceUnavailableException();
    const account = await this.ownAccount(request);
    const input = parse(phoneChallengeInput, request.body);
    await this.throttle.check('otp-ip', request.ip, 10, 3600);
    await this.throttle.check('otp-phone-hour', input.phone, 5, 3600);
    await this.throttle.check('otp-phone-minute', input.phone, 1);
    return phoneChallengeResponse.parse(await this.phone.request(account, input.phone));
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
    return publicAccount(await this.phone.upgrade(account, parse(listerUpgradeInput, request.body).listerType));
  }

  /** @param {Request} request */
  async oauthChallenge(request) {
    await this.allow(request, 'login', 10);
    const {provider} = parse(oauthChallengeInput, request.body);
    return oauthChallengeResponse.parse(await this.oauth.challenge(provider));
  }

  /** @param {Request} request */
  google(request) { return this.providerLogin('google', request); }

  /** @param {Request} request */
  apple(request) { return this.providerLogin('apple', request); }

  /** @param {'google' | 'apple'} provider @param {Request} request */
  async providerLogin(provider, request) {
    await this.allow(request, 'login', 10);
    identityKey();
    const {session, account} = await this.oauth.signIn(provider, parse(oauthInput, request.body));
    return publicSession(account, session);
  }

  /** @param {Request} request */
  async ownAccount(request) {
    const account = await authenticate(request.headers.authorization, this.database.pool);
    const ability = createMongoAbility([{action: 'update', subject: 'User', conditions: {id: account.id}}]);
    ForbiddenError.from(ability).throwUnlessCan('update', subject('User', {id: account.id}));
    return account;
  }

  /** @param {Request} request @param {string} action @param {number} limit */
  async allow(request, action, limit) {
    ForbiddenError.from(anonymous).throwUnlessCan(action, 'Session');
    await this.throttle.check(action, request.ip, limit);
  }
}

Controller('v1')(IdentityController);
UseFilters(IdentityProblems)(IdentityController);
Inject(IdentityDatabase)(IdentityController, undefined, 0);
Inject(IdentityThrottle)(IdentityController, undefined, 1);

/** @param {z.ZodType} value @param {'input' | 'output'} io */
function schema(value, io) {
  const {$schema, ...body} = z.toJSONSchema(value, {target: 'openapi-3.0', io});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (body);
}

/**
 * @param {'register' | 'login' | 'refresh' | 'logout' | 'me' | 'requestPhone' | 'verifyPhone' | 'upgrade' | 'oauthChallenge' | 'google' | 'apple'} method
 * @param {number} status
 * @param {z.ZodType} [body]
 * @param {z.ZodType} [output]
 * @param {string} [path]
 */
function route(method, status, body, output, path = body ? `auth/${method}` : method) {
  const prototype = IdentityController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, method);
  if (!descriptor) throw new Error('Missing identity handler');
  const mapping = body ? Post(path) : Get(path);
  mapping(prototype, method, descriptor);
  Req()(prototype, method, 0);
  HttpCode(status)(prototype, method, descriptor);
  Header('Cache-Control', 'no-store')(prototype, method, descriptor);
  ApiOperation({operationId: method === 'me' ? 'getMe' : method})(prototype, method, descriptor);
  ApiResponse({status, ...(output && {schema: schema(output, 'output')})})(prototype, method, descriptor);
  if (body) ApiBody({schema: schema(body, 'input')})(prototype, method, descriptor);
  if (method === 'register') ApiHeader({name: 'Idempotency-Key', required: true})(prototype, method, descriptor);
}

route('register', 201, registrationInput, accountResponse);
route('login', 200, loginInput, sessionResponse);
route('refresh', 200, refreshInput, sessionResponse);
route('logout', 204, refreshInput);
route('me', 200, undefined, accountResponse);
route('requestPhone', 202, phoneChallengeInput, phoneChallengeResponse, 'auth/otp/request');
route('verifyPhone', 200, phoneVerificationInput, accountResponse, 'auth/otp/verify');
route('upgrade', 200, listerUpgradeInput, accountResponse, 'me/upgrade-to-lister');
route('oauthChallenge', 200, oauthChallengeInput, oauthChallengeResponse, 'auth/oauth/challenge');
route('google', 200, oauthInput, sessionResponse, 'auth/oauth/google');
route('apple', 200, oauthInput, sessionResponse, 'auth/oauth/apple');

export class IdentityModule {}
Module({controllers: [IdentityController], providers: [IdentityDatabase, IdentityThrottle]})(IdentityModule);
