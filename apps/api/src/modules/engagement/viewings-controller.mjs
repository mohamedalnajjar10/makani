import {BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Param, Post, Query} from '@nestjs/common';
import {ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {
  idempotencyKey, viewingCancel, viewingConfirm, viewingCreate, viewingDecline,
  viewingDetail, viewingId, viewingPage, viewingPropose,
} from '@makani/validation';
import {authenticate, problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {changeViewing, createViewing, getViewing, listViewings} from './viewings.mjs';

const actor = (/** @type {string|undefined} */ auth) => authenticate(auth,propertyPool);
/** @template T @param {z.ZodType<T>} definition @param {unknown} raw */
function parse(definition,raw) {
  const value=definition.safeParse(raw);
  if (!value.success) throw new BadRequestException();
  return value.data;
}

export class ViewingsController {
  /** @param {string} h @param {string} id @param {unknown} body @param {string|undefined} key */
  async create(h,id,body,key) { return createViewing(await actor(h),parse(viewingId,id),parse(viewingCreate,body),parse(idempotencyKey,key)); }
  /** @param {string} h @param {string|undefined} cursor */
  async seeker(h,cursor) { return listViewings(await actor(h),'seeker',parse(viewingId.optional(),cursor)); }
  /** @param {string} h @param {string|undefined} cursor */
  async owner(h,cursor) { return listViewings(await actor(h),'owner',parse(viewingId.optional(),cursor)); }
  /** @param {string} h @param {string} id */
  async detail(h,id) { return getViewing(await actor(h),parse(viewingId,id)); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async propose(h,id,body) { return changeViewing(await actor(h),parse(viewingId,id),{kind:'propose',...parse(viewingPropose,body)}); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async confirm(h,id,body) { return changeViewing(await actor(h),parse(viewingId,id),{kind:'confirm',...parse(viewingConfirm,body)}); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async cancel(h,id,body) { return changeViewing(await actor(h),parse(viewingId,id),{kind:'cancel',...parse(viewingCancel,body)}); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async decline(h,id,body) { return changeViewing(await actor(h),parse(viewingId,id),{kind:'decline',...parse(viewingDecline,body)}); }
}
Controller('v1')(ViewingsController);

/** @param {z.ZodType} value */
function schema(value) {
  const {$schema,...shape}=z.toJSONSchema(value,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (shape);
}

/** @param {keyof ViewingsController} method @param {string} path @param {string} operationId @param {z.ZodType} [body] */
function route(method,path,operationId,body) {
  const proto=ViewingsController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(proto,method);
  if (!descriptor) throw new Error('Missing viewing operation');
  const paginated=method==='seeker'||method==='owner';
  const status=method==='create'?201:200;
  (body?Post:Get)(path)(proto,method,descriptor);
  ApiOperation({operationId})(proto,method,descriptor);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  Headers('authorization')(proto,method,0);
  if (paginated) {
    Query('cursor')(proto,method,1);
    ApiQuery({name:'cursor',required:false,schema:schema(viewingId)})(proto,method,descriptor);
  } else {
    Param('id')(proto,method,1);
    ApiParam({name:'id',schema:schema(viewingId)})(proto,method,descriptor);
  }
  if (body) {
    HttpCode(status)(proto,method,descriptor);
    Body()(proto,method,2);
    ApiBody({schema:schema(body)})(proto,method,descriptor);
  }
  if (method==='create') {
    Headers('idempotency-key')(proto,method,3);
    ApiHeader({name:'Idempotency-Key',required:true,schema:schema(idempotencyKey)})(proto,method,descriptor);
  }
  ApiResponse({status,schema:schema(paginated?viewingPage:viewingDetail)})(proto,method,descriptor);
  for (const failure of [400,401,403,404,409,503]) {
    ApiResponse({status:failure,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
}

route('create','properties/:id/viewing-requests','createViewingRequest',viewingCreate);
route('seeker','me/viewing-requests','listSeekerViewings');
route('owner','my/viewing-requests','listListerViewings');
route('detail','viewing-requests/:id','getViewingRequest');
route('propose','viewing-requests/:id/propose-slots','proposeViewingSlots',viewingPropose);
route('confirm','viewing-requests/:id/confirm','confirmViewingRequest',viewingConfirm);
route('cancel','viewing-requests/:id/cancel','cancelViewingRequest',viewingCancel);
route('decline','viewing-requests/:id/decline','declineViewingRequest',viewingDecline);
