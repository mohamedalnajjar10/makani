import {BadRequestException,Body,Controller,Get,Header,Headers,Inject,Module,Param,Patch,Post,Query,Req} from '@nestjs/common';
import {ApiBody,ApiHeader,ApiOperation,ApiParam,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {
  adminPlanRequests,assignmentInput,assignmentResponse,compoundDetail,compoundId,compoundLeadChange,compoundLeadInput,
  compoundLeadPage,compoundLeadReceipt,compoundSlug,egpPrice,idempotencyKey,listingEntitlements,planCatalog,planRequest,planRequestInput,planRequestPage,
} from '@makani/validation';
import {authenticate,IdentityThrottle,problemSchema,resolveClientIp} from '../identity/index.mjs';
import {propertyPool} from '../properties/index.mjs';
import {changeCompoundLead,getCompoundPage,listCompoundLeads,submitCompoundLead} from './compounds.mjs';
import {activatePlan,entitlements,listPlanRequests,listPlans,submitPlanRequest} from './plans.mjs';

const uuid=z.uuid(), cursor=uuid.optional();
const leadFilters=z.object({cursor,compoundId:compoundId.optional(),budgetMin:egpPrice.optional(),budgetMax:egpPrice.optional()});

/** @template T @param {z.ZodType<T>} schema @param {unknown} raw */
function parse(schema,raw) {
  const parsed=schema.safeParse(raw);
  if (!parsed.success) throw new BadRequestException();
  return parsed.data;
}
const auth=(/** @type {string|undefined} */ header)=>authenticate(header,propertyPool);

class CommerceController {
  /** @param {IdentityThrottle} throttle */
  constructor(throttle) { this.throttle=throttle; }
  async plans() { return listPlans(); }
  /** @param {string} slug */
  async compound(slug) { return getCompoundPage(parse(compoundSlug,slug)); }
  /** @param {import('fastify').FastifyRequest} req @param {string} id @param {unknown} body @param {string} key */
  async consultation(req,id,body,key) {
    await this.throttle.check('consultation',resolveClientIp(req),15,3600);
    return submitCompoundLead(parse(compoundId,id),parse(compoundLeadInput,body),parse(idempotencyKey,key));
  }
  /** @param {string} h @param {unknown} body @param {string} key */
  async request(h,body,key) { return submitPlanRequest(await auth(h),parse(planRequestInput,body),parse(idempotencyKey,key)); }
  /** @param {string} h @param {unknown} raw */
  async history(h,raw) { return listPlanRequests(await auth(h),parse(cursor,raw),false); }
  /** @param {string} h @param {unknown} raw */
  async queue(h,raw) { return listPlanRequests(await auth(h),parse(cursor,raw),true); }
  /** @param {string} h */
  async balance(h) { return entitlements(await auth(h)); }
  /** @param {string} h @param {string} id @param {unknown} body @param {string} key */
  async activate(h,id,body,key) { return activatePlan(await auth(h),parse(uuid,id),parse(assignmentInput,body),parse(idempotencyKey,key)); }
  /** @param {string} h @param {unknown} query */
  async leads(h,query) { return listCompoundLeads(await auth(h),parse(leadFilters,query)); }
  /** @param {string} h @param {string} id @param {unknown} body */
  async patchLead(h,id,body) { return changeCompoundLead(await auth(h),parse(uuid,id),parse(compoundLeadChange,body)); }
}
Controller('v1')(CommerceController);
Inject(IdentityThrottle)(CommerceController,undefined,0);

/** @param {z.ZodType} definition */
function shape(definition) {
  const {$schema,...rest}=z.toJSONSchema(definition,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (rest);
}

/** @typedef {'auth'|'req'|'id'|'userId'|'slug'|'cursor'|'filters'|'body'|'key'} Arg */
/** @param {keyof CommerceController} method @param {typeof Get} verb @param {string} path @param {string} operationId
 * @param {Arg[]} args @param {z.ZodType} response @param {z.ZodType} [body] */
function route(method,verb,path,operationId,args,response,body) {
  const proto=CommerceController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(proto,method);
  if(!descriptor) throw new Error('Missing commerce route');
  verb(path)(proto,method,descriptor);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  ApiOperation({operationId})(proto,method,descriptor);
  ApiResponse({status:verb===Post?201:200,schema:shape(response)})(proto,method,descriptor);
  for (const status of [400,401,403,404,409,429,503]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
  if(body) ApiBody({schema:shape(body)})(proto,method,descriptor);
  for (const [index,arg] of args.entries()) {
    switch(arg) {
      case 'auth': Headers('authorization')(proto,method,index); break;
      case 'req': Req()(proto,method,index); break;
      case 'body': Body()(proto,method,index); break;
      case 'key':
        Headers('idempotency-key')(proto,method,index);
        ApiHeader({name:'Idempotency-Key',required:true,schema:shape(idempotencyKey)})(proto,method,descriptor); break;
      case 'cursor':
        Query('cursor')(proto,method,index);
        ApiQuery({name:'cursor',required:false,schema:shape(uuid)})(proto,method,descriptor); break;
      case 'filters':
        Query()(proto,method,index);
        for(const name of ['cursor','compoundId','budgetMin','budgetMax']) ApiQuery({name,required:false,type:String})(proto,method,descriptor);
        break;
      default:
        Param(arg)(proto,method,index);
        ApiParam({name:arg,type:String})(proto,method,descriptor);
    }
  }
}

route('plans',Get,'plans','listPlans',[],planCatalog);
route('request',Post,'plan-requests','submitPlanRequest',['auth','body','key'],planRequest,planRequestInput);
route('history',Get,'me/plan-requests','listMyPlanRequests',['auth','cursor'],planRequestPage);
route('balance',Get,'me/entitlements','getEntitlements',['auth'],listingEntitlements);
route('queue',Get,'admin/plan-requests','listAdminPlanRequests',['auth','cursor'],adminPlanRequests);
route('activate',Post,'admin/users/:userId/plan-assignments','activatePlanAssignment',['auth','userId','body','key'],assignmentResponse,assignmentInput);
route('compound',Get,'compounds/:slug','getCompoundPage',['slug'],compoundDetail);
route('consultation',Post,'compounds/:id/leads','submitCompoundLead',['req','id','body','key'],compoundLeadReceipt,compoundLeadInput);
route('leads',Get,'admin/compound-leads','listAdminCompoundLeads',['auth','filters'],compoundLeadPage);
route('patchLead',Patch,'admin/compound-leads/:id','patchCompoundLead',['auth','id','body'],compoundLeadReceipt,compoundLeadChange);

export class CommerceModule {}
Module({controllers:[CommerceController],providers:[IdentityThrottle]})(CommerceModule);
export {expirePlans} from './plans.mjs';
