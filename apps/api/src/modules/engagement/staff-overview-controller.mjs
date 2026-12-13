import {BadRequestException,Controller,Get,Header,Headers,Query} from '@nestjs/common';
import {ApiOperation,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {adminMetrics,auditFilters,auditPage,moderationQueue} from '@makani/validation';
import {authenticate,problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {listAudit,overviewMetrics,pendingModeration} from './staff-overview.mjs';

const actor=(/** @type {string|undefined} */ h)=>authenticate(h,propertyPool);
export class StaffOverviewController {
  /** @param {string} h @param {unknown} cursor */
  async moderation(h,cursor) {
    const result=z.string().max(600).optional().safeParse(cursor);
    if(!result.success) throw new BadRequestException();
    return pendingModeration(await actor(h),result.data);
  }
  /** @param {string} h */
  async metrics(h) {return overviewMetrics(await actor(h));}
  /** @param {string} h @param {unknown} raw */
  async audit(h,raw) {
    const result=auditFilters.safeParse(raw);
    if(!result.success) throw new BadRequestException();
    return listAudit(await actor(h),result.data);
  }
}
Controller('v1/admin')(StaffOverviewController);
/** @param {keyof StaffOverviewController} method @param {string} path @param {string} operation @param {z.ZodType} output */
function route(method,path,operation,output) {
  const proto=StaffOverviewController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(proto,method);
  if(!descriptor) throw new Error('Missing overview route');
  Get(path)(proto,method,descriptor);
  Headers('authorization')(proto,method,0);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  ApiOperation({operationId:operation})(proto,method,descriptor);
  const {$schema,...shape}=z.toJSONSchema(output,{target:'openapi-3.0'});
  ApiResponse({status:200,schema:/** @type {import('@nestjs/swagger').SchemaObject} */ (shape)})(proto,method,descriptor);
  if(method==='moderation'){
    Query('cursor')(proto,method,1);
    ApiQuery({name:'cursor',type:String,required:false})(proto,method,descriptor);
  }
  if(method==='audit'){
    Query()(proto,method,1);
    for (const name of Object.keys(auditFilters.shape)) ApiQuery({name,type:String,required:false})(proto,method,descriptor);
  }
  for (const status of [400,401,403,404]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
}
route('moderation','moderation/queue','listModerationQueue',moderationQueue);
route('metrics','analytics/overview','getAdminOverviewMetrics',adminMetrics);
route('audit','audit-logs','listAuditEvents',auditPage);
