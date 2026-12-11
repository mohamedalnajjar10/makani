import 'reflect-metadata';
import assert from 'node:assert/strict';
import {Controller, Get, Module, ServiceUnavailableException} from '@nestjs/common';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import Redis from 'ioredis';
import {APP_FILTER, APP_GUARD, NestFactory} from '@nestjs/core';
import {FastifyAdapter} from '@nestjs/platform-fastify';
import {ApiOkResponse, ApiOperation} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import {healthResponse} from '@makani/validation';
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
    .replace(/\+20(?:10|11|12|15)\d{8}\b/g, '[REDACTED_PHONE]')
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
        const record = /** @type {{name?: string, statusCode?: number, status?: number, code?: string}} */ (err ?? {});
        return {
          type: typeof record.name === 'string' ? record.name : 'Error',
          message: 'redacted',
          stack: '',
          statusCode: typeof record.statusCode === 'number' ? record.statusCode
            : (typeof record.status === 'number' ? record.status : undefined),
          code: typeof record.code === 'string' ? record.code : undefined,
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
  health() {
    ForbiddenError.from(healthAbility).throwUnlessCan('read', 'Health');
    return healthResponse.parse({status: 'ok'});
  }
  async ready() {
    ForbiddenError.from(healthAbility).throwUnlessCan('read','Health');
    const redis=new Redis(process.env.VALKEY_URL||'redis://127.0.0.1:16379',{
      lazyConnect:true,connectTimeout:1500,commandTimeout:1500,maxRetriesPerRequest:0,retryStrategy:()=>null,
    });
    redis.on('error',()=>{});
    try {
      await Promise.all([
        propertyPool.query('SELECT 1'),
        redis.ping(),
        fetch(new URL('/health',process.env.MEILISEARCH_URL||'http://127.0.0.1:17700'),{
          signal:AbortSignal.timeout(1500),redirect:'error',
        }).then(async response=>{
          if(!response.ok||(await response.json()).status!=='available') throw new Error('Search unavailable');
        }),
      ]);
      return healthResponse.parse({status:'ok'});
    } catch {
      throw new ServiceUnavailableException();
    } finally {
      redis.disconnect();
    }
  }
}
Controller()(HealthController);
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

class AppModule {}
Module({
  imports: [ReferenceModule, IdentityModule, PropertiesModule, SearchModule, EngagementModule, CommerceModule],
  controllers: [HealthController, AdminFactorController, StaffUsersController],
  providers: [IdentityThrottle, {provide: APP_FILTER, useClass: IdentityProblems}, {provide: APP_GUARD, useClass: AdminStepUpGuard}],
})(AppModule);

/** @param {{loggerStream?: import('node:stream').Writable,bullBoard?:boolean}} [options] */
export const createApp = (options = {}) => {
  const adapter=new FastifyAdapter({logger:createLoggerConfig(options.loggerStream),disableRequestLogging:true,bodyLimit:1024*1024});
  const allowedOrigins=[process.env.MAKANI_WEB_ORIGIN,process.env.MAKANI_ADMIN_ORIGIN]
    .filter(value=>typeof value==='string');
  const server=/** @type {import('fastify').FastifyInstance} */ (adapter.getInstance());
  server.register(cors,{origin:allowedOrigins,methods:['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']});
  server.register(helmet,{frameguard:{action:'deny'},crossOriginResourcePolicy:{policy:'same-site'}});
  if(options.bullBoard) attachMaintenanceBoard(adapter.getInstance());
  return NestFactory.create(AppModule,adapter,{rawBody:true});
};
