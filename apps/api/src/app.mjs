import 'reflect-metadata';
import assert from 'node:assert/strict';
import {Controller, Get, Inject, Module, ServiceUnavailableException} from '@nestjs/common';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import {APP_FILTER, APP_GUARD, NestFactory} from '@nestjs/core';
import {FastifyAdapter} from '@nestjs/platform-fastify';
import {ApiOkResponse, ApiOperation} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import {healthResponse} from '@makani/validation';
import {assertProductionConfig, isProduction, resolveMeilisearchUrl} from './config.mjs';
import {shutdownObservability} from './observability.mjs';
import {ReferenceModule} from './modules/reference/index.mjs';
import {AdminFactorController, AdminStepUpGuard, defineAbilityFor, IdentityModule, IdentityProblems, IdentityThrottle, StaffUsersController} from './modules/identity/index.mjs';
import {attachMaintenanceBoard,CommerceModule} from './modules/commerce/index.mjs';
import {EngagementModule} from './modules/engagement/index.mjs';
import {SearchModule} from './modules/search/index.mjs';

import {PropertiesModule,propertyPool} from './modules/properties/index.mjs';

const healthAbility = defineAbilityFor(null);

const sensitivePaths = [
  'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-hub-signature-256"]',
  'res.headers["set-cookie"]', '*.password', '*.passwordHash', '*.password_hash',
  '*.refreshToken', '*.accessToken', '*.idToken', '*.code', '*.phone', '*.phone_e164',
  '*.turnstile', '*.secret', '*.token', '*.apiKey', '*.apiSecret',
];

/** @param {string} value */
export function scrubSensitiveText(value) {
  return value
    .replace(/(\/v1\/webhooks\/whatsapp)\?[^\s]*/g, '$1')
    .replace(/(?:\+|%2[bB])20(?:10|11|12|15)\d{8}\b/g, '[REDACTED_PHONE]')
    .replace(/[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]');
}

/** @param {import('node:stream').Writable} [stream] */
export function createLoggerConfig(stream) {
  return {
    ...(stream ? {stream} : {}),
    redact: {paths: sensitivePaths, censor: '[REDACTED]'},
    serializers: {
      /** @param {unknown} err */
      err(err) {
        const record = /** @type {{name?: string, statusCode?: number, status?: number, code?: string, constraint?: string, stack?: string}} */ (err ?? {});
        const frames = typeof record.stack === 'string'
          ? record.stack.split('\n').slice(1, 9).map(line => line.trim()).join('\n')
          : '';
        return {
          type: typeof record.name === 'string' ? record.name : 'Error',
          message: 'redacted',
          stack: frames,
          statusCode: typeof record.statusCode === 'number' ? record.statusCode
            : (typeof record.status === 'number' ? record.status : undefined),
          code: typeof record.code === 'string' ? record.code : undefined,
          constraint: typeof record.constraint === 'string' ? record.constraint : undefined,
        };
      },
      /** @param {{method?: string, url?: string, headers?: Record<string, unknown>}} req */
      req(req) {
        return {
          method: req.method,
          url: typeof req.url === 'string' ? scrubSensitiveText(req.url) : req.url,
        };
      },
    },
  };
}

class HealthController {
  /** @type {{ok: boolean, expiresAt: number} | null} */
  readyCache = null;
  /** @type {Promise<boolean> | null} */
  readyInflight = null;

  /** @param {IdentityThrottle} throttle */
  constructor(throttle) {
    this.throttle = throttle;
  }

  health() {
    ForbiddenError.from(healthAbility).throwUnlessCan('read', 'Health');
    return healthResponse.parse({status: 'ok'});
  }

  async ready() {
    ForbiddenError.from(healthAbility).throwUnlessCan('read', 'Health');
    const now = Date.now();
    if (this.readyCache && this.readyCache.expiresAt > now) {
      if (!this.readyCache.ok) throw new ServiceUnavailableException();
      return healthResponse.parse({status: 'ok'});
    }
    if (!this.readyInflight) {
      this.readyInflight = (async () => {
        try {
          await Promise.all([
            propertyPool.query('SELECT 1'),
            this.throttle.redis.ping(),
            fetch(new URL('/health', resolveMeilisearchUrl()), {
              signal: AbortSignal.timeout(1500), redirect: 'error',
            }).then(async response => {
              if (!response.ok || (await response.json()).status !== 'available') throw new Error('Search unavailable');
            }),
          ]);
          this.readyCache = {ok: true, expiresAt: Date.now() + 2000};
          return true;
        } catch {
          this.readyCache = {ok: false, expiresAt: Date.now() + 1000};
          return false;
        } finally {
          this.readyInflight = null;
        }
      })();
    }
    const ok = await this.readyInflight;
    if (!ok) throw new ServiceUnavailableException();
    return healthResponse.parse({status: 'ok'});
  }
}
Controller()(HealthController);
Inject(IdentityThrottle)(HealthController, undefined, 0);
const descriptor = Object.getOwnPropertyDescriptor(HealthController.prototype, 'health');
assert(descriptor);
Get('health')(HealthController.prototype, 'health', descriptor);
ApiOperation({operationId: 'getHealth'})(HealthController.prototype, 'health', descriptor);
const {$schema, ...schema} = z.toJSONSchema(healthResponse, {target: 'openapi-3.0'});
// Zod emits the OpenAPI 3.0 schema at runtime.
ApiOkResponse({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (schema)})(HealthController.prototype, 'health', descriptor);
const readiness=Object.getOwnPropertyDescriptor(HealthController.prototype,'ready');
assert(readiness);
Get('health/ready')(HealthController.prototype,'ready',readiness);
ApiOperation({operationId:'getReadiness'})(HealthController.prototype,'ready',readiness);
ApiOkResponse({schema:/** @type {import('@nestjs/swagger').SchemaObject} */(schema)})(HealthController.prototype,'ready',readiness);

class AppModule {
  async onApplicationShutdown() {
    await shutdownObservability();
  }
}
Module({
  imports: [ReferenceModule, IdentityModule, PropertiesModule, SearchModule, EngagementModule, CommerceModule],
  controllers: [HealthController, AdminFactorController, StaffUsersController],
  providers: [{provide: APP_FILTER, useClass: IdentityProblems}, {provide: APP_GUARD, useClass: AdminStepUpGuard}],
})(AppModule);

/** @param {{loggerStream?: import('node:stream').Writable,bullBoard?:boolean}} [options] */
export const createApp = (options = {}) => {
  assertProductionConfig();
  const adapter=new FastifyAdapter({logger:createLoggerConfig(options.loggerStream),bodyLimit:1024*1024});
  const rawOrigins=[process.env.MAKANI_WEB_ORIGIN,process.env.MAKANI_ADMIN_ORIGIN]
    .filter(/** @returns {value is string} */ value=>typeof value==='string' && value.length > 0);
  const allowedOriginSet=new Set(rawOrigins);
  if (!isProduction()) {
    for (const origin of rawOrigins) {
      if (/^http:\/\/localhost(:\d+)?$/.test(origin)) allowedOriginSet.add(origin.replace('://localhost', '://127.0.0.1'));
      if (/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) allowedOriginSet.add(origin.replace('://127.0.0.1', '://localhost'));
    }
  }
  const allowedOrigins=[...allowedOriginSet];
  const server=/** @type {import('fastify').FastifyInstance} */ (adapter.getInstance());
  server.register(cors,{
    origin:allowedOrigins,
    credentials:true,
    methods:['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'],
  });
  server.register(helmet,{frameguard:{action:'deny'},crossOriginResourcePolicy:{policy:'same-site'}});
  if(options.bullBoard) attachMaintenanceBoard(adapter.getInstance());
  return NestFactory.create(AppModule,adapter,{rawBody:true});
};
