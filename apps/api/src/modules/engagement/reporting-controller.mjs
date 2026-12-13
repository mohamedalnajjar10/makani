import {BadRequestException,Body,Controller,Get,Header,Headers,Param,Patch,Post,Query} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiParam,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {leadInput,leadReceipt,leadStats,reportDecision,reportGroups,reportInput,reportReceipt,viewingId} from '@makani/validation';
import {authenticate,problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {addLeadAction,createReport,listLeadStats,pendingReports,resolveReport} from './reporting.mjs';

/** @template T @param {z.ZodType<T>} definition @param {unknown} raw */
function parse(definition,raw) {
  const result=definition.safeParse(raw);
  if(!result.success) throw new BadRequestException();
  return result.data;
}
const auth=(/** @type {string|undefined} */ header)=>authenticate(header,propertyPool);

export class ReportingController {
  /** @param {string} h @param {string} id @param {unknown} body */
  async report(h,id,body) { return createReport(await auth(h),parse(viewingId,id),parse(reportInput,body)); }
  /** @param {string} h @param {string|undefined} cursor */
  async reports(h,cursor) { return pendingReports(await auth(h),parse(viewingId.optional(),cursor)); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async resolve(h,id,body) { return resolveReport(await auth(h),parse(viewingId,id),parse(reportDecision,body)); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async lead(h,id,body) { return addLeadAction(await auth(h),parse(viewingId,id),parse(leadInput,body)); }
  /** @param {string} h @param {string|undefined} cursor */
  async dashboard(h,cursor) { return listLeadStats(await auth(h),parse(viewingId.optional(),cursor)); }
  /** @param {string} h @param {string} id */
  async stats(h,id) { return listLeadStats(await auth(h),undefined,parse(viewingId,id)); }
}
Controller('v1')(ReportingController);

/** @param {z.ZodType} value */
function schema(value) {
  const {$schema,...schema}=z.toJSONSchema(value,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (schema);
}

/** @param {keyof ReportingController} method @param {typeof Get} verb @param {string} path
 * @param {string} operation @param {z.ZodType} result @param {z.ZodType} [input] */
function route(method,verb,path,operation,result,input) {
  const proto=ReportingController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(proto,method);
  if(!descriptor) throw new Error('Missing reporting route');
  verb(path)(proto,method,descriptor);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  Headers('authorization')(proto,method,0);
  if(path.includes(':id')) {
    Param('id')(proto,method,1);
    ApiParam({name:'id',schema:schema(viewingId)})(proto,method,descriptor);
  } else {
    Query('cursor')(proto,method,1);
    ApiQuery({name:'cursor',required:false,schema:schema(viewingId)})(proto,method,descriptor);
  }
  if(input) {
    ApiBody({schema:schema(input)})(proto,method,descriptor);
    Body()(proto,method,2);
  }
  ApiOperation({operationId:operation})(proto,method,descriptor);
  ApiResponse({status:verb===Post?201:200,schema:schema(result)})(proto,method,descriptor);
  for(const status of [400,401,403,404,409]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
}

route('report',Post,'properties/:id/reports','reportProperty',reportReceipt,reportInput);
route('reports',Get,'admin/reports','listReportedProperties',reportGroups);
route('resolve',Patch,'admin/reports/:id','resolvePropertyReport',reportReceipt,reportDecision);
route('lead',Post,'properties/:id/lead-events','recordLeadAction',leadReceipt,leadInput);
route('dashboard',Get,'my/lead-events','listLeadDashboard',leadStats);
route('stats',Get,'my/properties/:id/stats','getPropertyLeadStats',leadStats);
