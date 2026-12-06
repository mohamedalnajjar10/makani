import 'reflect-metadata';
import assert from 'node:assert/strict';
import {Controller, Get, Module} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {FastifyAdapter} from '@nestjs/platform-fastify';
import {ApiOkResponse, ApiOperation} from '@nestjs/swagger';
import {ForbiddenError, createMongoAbility} from '@casl/ability';
import {z} from 'zod';
import {healthResponse} from '@makani/validation';
import {ReferenceModule} from './modules/reference/index.mjs';
import {IdentityModule} from './modules/identity/index.mjs';

const healthAbility = createMongoAbility([{action: 'read', subject: 'Health'}]);

class HealthController {
  health() {
    ForbiddenError.from(healthAbility).throwUnlessCan('read', 'Health');
    return healthResponse.parse({status: 'ok'});
  }
}
Controller()(HealthController);
const descriptor = Object.getOwnPropertyDescriptor(HealthController.prototype,'health');
assert(descriptor);
Get('health')(HealthController.prototype,'health',descriptor);
ApiOperation({operationId:'getHealth'})(HealthController.prototype,'health',descriptor);
const {$schema, ...schema} = z.toJSONSchema(healthResponse, {target:'openapi-3.0'});
// Zod emits the OpenAPI 3.0 schema at runtime.
ApiOkResponse({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (schema)})(HealthController.prototype,'health',descriptor);

class AppModule {}
Module({imports:[ReferenceModule,IdentityModule],controllers:[HealthController]})(AppModule);
export const createApp = () => NestFactory.create(AppModule,new FastifyAdapter({logger:true,disableRequestLogging:true}),{rawBody:true});
