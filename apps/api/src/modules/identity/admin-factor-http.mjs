import {BadRequestException,Body,Controller,Get,Header,Headers,Inject,Post,UnauthorizedException} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiResponse} from '@nestjs/swagger';
import pg from 'pg';
import {z} from 'zod';
import {adminChallenge,adminEnrollment,adminFactorStatus as statusShape} from '@makani/validation';
import {authenticate} from './access.mjs';
import {adminFactorStatus,confirmAdminFactor,enrollAdminFactor,staffStepUpRequired} from './admin-factor.mjs';
import {IdentityThrottle} from './throttle.mjs';
import {problemSchema} from './problems.mjs';

const pool=new pg.Pool({connectionTimeoutMillis:3000,max:8,statement_timeout:5000,allowExitOnIdle:true,connectionString:process.env.DATABASE_URL||'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev'});
/** @param {string|undefined} header */
async function staff(header) {
  const actor=await authenticate(header,pool);
  return {id:actor.id,role:actor.role,sessionId:actor.sessionId};
}

export class AdminFactorController {
  /** @param {IdentityThrottle} throttle */
  constructor(throttle) { this.throttle=throttle; }
  /** @param {string|undefined} h */
  async status(h) { return adminFactorStatus(pool,await staff(h)); }
  /** @param {string|undefined} h */
  async enroll(h) {
    const actor=await staff(h);
    await this.throttle.check('admin:totp-enroll',actor.id,5,3600);
    return enrollAdminFactor(pool,actor);
  }
  /** @param {string|undefined} h @param {unknown} raw */
  async challenge(h,raw) {
    const actor=await staff(h);
    const input=adminChallenge.safeParse(raw);
    if (!input.success) throw new BadRequestException();
    await this.throttle.check('admin:totp',actor.id,8,300);
    return confirmAdminFactor(pool,actor,input.data.code);
  }
}
Controller('v1/admin/2fa')(AdminFactorController);
Inject(IdentityThrottle)(AdminFactorController,undefined,0);
/** @param {z.ZodType} value */
function shape(value) {
  const {$schema,...schema}=z.toJSONSchema(value,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (schema);
}
/** @param {keyof AdminFactorController} method @param {string} operation @param {typeof Post} verb @param {z.ZodType} result */
function route(method,operation,verb,result) {
  const proto=AdminFactorController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(proto,method);
  if (!descriptor) throw new Error('Missing admin factor operation');
  verb(method)(proto,method,descriptor);
  Headers('authorization')(proto,method,0);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  ApiOperation({operationId:operation})(proto,method,descriptor);
  ApiResponse({status:verb===Get?200:201,schema:shape(result)})(proto,method,descriptor);
  for (const status of [400,401,403,409,429,503]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
  if (method==='challenge') { Body()(proto,method,1); ApiBody({schema:shape(adminChallenge)})(proto,method,descriptor); }
}
route('status','getAdminFactorStatus',Get,statusShape);
route('enroll','enrollAdminSecondFactor',Post,adminEnrollment);
route('challenge','verifyAdminSecondFactor',Post,statusShape);

/** @param {string|undefined} header */
export async function requireStaffStepUp(header) {
  const actor=await staff(header);
  const status=await adminFactorStatus(pool,actor);
  if (status.required&&!status.verifiedUntil) throw new UnauthorizedException({code:'ADMIN_TOTP_REQUIRED'});
  return actor;
}

export class AdminStepUpGuard {
  /** @param {import('@nestjs/common').ExecutionContext} context */
  async canActivate(context) {
    const request=/** @type {import('fastify').FastifyRequest} */ (context.switchToHttp().getRequest());
    const route=request.routeOptions.url || request.url;
    if (!staffStepUpRequired() || !route.startsWith('/v1/admin/') || route.startsWith('/v1/admin/2fa/')) return true;
    await requireStaffStepUp(request.headers.authorization);
    return true;
  }
}
