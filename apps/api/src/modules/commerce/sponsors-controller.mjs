import {BadRequestException,Body,Controller,Delete,Get,Header,Headers,Inject,Param,Post,Put,Query,Req} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiParam,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {sponsorAdminPage,sponsorInput,sponsorInteraction,sponsorQuery,sponsorRecorded,sponsorSlot,viewingId} from '@makani/validation';
import {authenticate,IdentityThrottle,problemSchema,resolveClientIp} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {SponsorMetrics} from './sponsor-metrics.mjs';
import {checkSponsor,publicSponsors,saveSponsor,staffSponsors,stopSponsor} from './sponsors.mjs';

/** @template T @param {z.ZodType<T>} definition @param {unknown} input */
function parse(definition,input) {
  const result=definition.safeParse(input);
  if(!result.success) throw new BadRequestException();
  return result.data;
}
const auth=(/** @type {string|undefined} */ header)=>authenticate(header,propertyPool);

export class SponsorsController {
  /** @param {SponsorMetrics} metrics @param {IdentityThrottle} throttle */
  constructor(metrics,throttle) {this.metrics=metrics;this.throttle=throttle;}
  /** @param {unknown} query */
  async active(query) {return publicSponsors(parse(sponsorQuery,query));}
  /** @param {string} h @param {unknown} cursor */
  async list(h,cursor) {return staffSponsors(await auth(h),parse(viewingId.optional(),cursor));}
  /** @param {string} h @param {string} id @param {unknown} body */
  async save(h,id,body) {return saveSponsor(await auth(h),parse(viewingId,id),parse(sponsorInput,body));}
  /** @param {string} h @param {string} id */
  async stop(h,id) {return stopSponsor(await auth(h),parse(viewingId,id));}
  /** @param {import('fastify').FastifyRequest} req @param {string} id @param {unknown} body */
  async impression(req,id,body) {return this.record(req,id,body,'impressions');}
  /** @param {import('fastify').FastifyRequest} req @param {string} id @param {unknown} body */
  async click(req,id,body) {return this.record(req,id,body,'clicks');}
  /** @param {import('fastify').FastifyRequest} req @param {string} id @param {unknown} body @param {'impressions'|'clicks'} metric */
  async record(req,id,body,metric) {
    const key=parse(viewingId,id),input=parse(sponsorInteraction,body);
    await this.throttle.check('sponsor:'+metric,resolveClientIp(req),120,60);
    await checkSponsor(key);
    await this.metrics.record(key,input.actionId,metric);
    return {recorded:true};
  }
}
Controller('v1')(SponsorsController);
Inject(SponsorMetrics)(SponsorsController,undefined,0);
Inject(IdentityThrottle)(SponsorsController,undefined,1);
/** @param {z.ZodType} input */
function schema(input) {
  const {$schema,...shape}=z.toJSONSchema(input,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (shape);
}
/** @param {keyof SponsorsController} method @param {typeof Get} verb @param {string} path @param {string} operation
 * @param {z.ZodType} output @param {z.ZodType} [body] */
function route(method,verb,path,operation,output,body) {
  const controller=SponsorsController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(controller,method);
  if(!descriptor) throw new Error('Missing sponsorship route');
  verb(path)(controller,method,descriptor);
  Header('Cache-Control','private, no-store')(controller,method,descriptor);
  if(method==='active') {
    Query()(controller,method,0);
    for(const name of Object.keys(sponsorQuery.shape)) ApiQuery({name,type:String,required:false})(controller,method,descriptor);
  } else {
    (verb===Post?Req():Headers('authorization'))(controller,method,0);
    if(path.includes(':id')) {
      Param('id')(controller,method,1);
      ApiParam({name:'id',schema:schema(viewingId)})(controller,method,descriptor);
    } else {
      Query('cursor')(controller,method,1);
      ApiQuery({name:'cursor',required:false,schema:schema(viewingId)})(controller,method,descriptor);
    }
  }
  if(body) {Body()(controller,method,2); ApiBody({schema:schema(body)})(controller,method,descriptor);}
  ApiOperation({operationId:operation})(controller,method,descriptor);
  ApiResponse({status:verb===Post?201:200,schema:schema(output)})(controller,method,descriptor);
  for(const status of [400,401,403,404,429,503]) {
    ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(controller,method,descriptor);
  }
}

route('active',Get,'sponsored-slots','listPublicSponsors',sponsorSlot.array());
route('list',Get,'admin/sponsored-slots','listAdminSponsors',sponsorAdminPage);
route('save',Put,'admin/sponsored-slots/:id','saveAdminSponsor',sponsorSlot,sponsorInput);
route('stop',Delete,'admin/sponsored-slots/:id','disableAdminSponsor',sponsorSlot);
route('impression',Post,'sponsored-slots/:id/impression','recordSponsorImpression',sponsorRecorded,sponsorInteraction);
route('click',Post,'sponsored-slots/:id/click','recordSponsorClick',sponsorRecorded,sponsorInteraction);
