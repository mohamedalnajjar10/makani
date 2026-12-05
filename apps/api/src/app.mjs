import 'reflect-metadata';
import {Controller, Get, Module} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {FastifyAdapter} from '@nestjs/platform-fastify';
import {ApiOkResponse, ApiOperation} from '@nestjs/swagger';
import {z} from 'zod';
import {healthResponse} from '@makani/validation';

class HealthController {
  health() { return healthResponse.parse({status:'ok'}); }
}
Controller()(HealthController);
const descriptor = Object.getOwnPropertyDescriptor(HealthController.prototype,'health');
Get('health')(HealthController.prototype,'health',descriptor);
ApiOperation({operationId:'getHealth'})(HealthController.prototype,'health',descriptor);
const {$schema, ...schema} = z.toJSONSchema(healthResponse, {target:'openapi-3.0'});
ApiOkResponse({schema})(HealthController.prototype,'health',descriptor);

class AppModule {}
Module({controllers:[HealthController]})(AppModule);
export const createApp = () => NestFactory.create(AppModule,new FastifyAdapter({logger:true}));
