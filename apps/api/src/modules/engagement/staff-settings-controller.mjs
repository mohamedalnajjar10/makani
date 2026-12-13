import {BadRequestException,Controller,Delete,Get,Header,Post,Put,Req} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiParam,ApiQuery,ApiResponse} from '@nestjs/swagger';
import {queueOverview,synonymPage,synonymTerm,synonymValues,taxonomyEntries,taxonomyEntry,taxonomyId,taxonomyUpdate,toolsResult} from '@makani/validation';
import {z} from 'zod';
import {authenticate,problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {changeSynonym,listSynonyms,listTaxonomy,queueSearchSetting,queueStatuses,saveTaxonomy} from './staff-settings.mjs';

/** @typedef {import('fastify').FastifyRequest<{Params:{kind:string,id:string,term:string},Querystring:{cursor?:string}}> } Request */
const actor=(/** @type {Request} */ request)=>authenticate(request.headers.authorization,propertyPool);
/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema,input) {
  const data=schema.safeParse(input);
  if(!data.success) throw new BadRequestException();
  return data.data;
}
export class StaffSettingsController {
  /** @param {Request} req */
  async taxonomy(req) {return listTaxonomy(await actor(req));}
  /** @param {Request} req */
  async taxonomySave(req) {
    return saveTaxonomy(await actor(req),parse(taxonomyEntry.shape.kind,req.params.kind),parse(taxonomyId,req.params.id),parse(taxonomyUpdate,req.body));
  }
  /** @param {Request} req */
  async synonyms(req) {return listSynonyms(await actor(req),parse(z.string().max(80).optional(),req.query.cursor)??null);}
  /** @param {Request} req */
  async synonymSave(req) {return changeSynonym(await actor(req),parse(synonymTerm,req.params.term),parse(synonymValues,req.body).values);}
  /** @param {Request} req */
  async synonymDelete(req) {return changeSynonym(await actor(req),parse(synonymTerm,req.params.term),[]);}
  /** @param {Request} req */
  async synonymsApply(req) {return queueSearchSetting(await actor(req),'search.synonyms_apply');}
  /** @param {Request} req */
  async cache(req) {return queueSearchSetting(await actor(req),'search.cache_invalidate');}
  /** @param {Request} req */
  async queues(req) {return queueStatuses(await actor(req));}
}
Controller('v1/admin')(StaffSettingsController);
/** @param {z.ZodType} item */
function json(item) {
  const {$schema,...shape}=z.toJSONSchema(item,{target:'openapi-3.0',io:'input'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */(shape);
}
/** @param {keyof StaffSettingsController} method @param {typeof Get} verb @param {string} path @param {string} operation
 * @param {z.ZodType} result @param {z.ZodType} [input] */
function route(method,verb,path,operation,result,input) {
  const target=StaffSettingsController.prototype;
  const descriptor=Object.getOwnPropertyDescriptor(target,method);
  if(!descriptor) throw new Error('Missing settings route');
  verb(path)(target,method,descriptor);
  Req()(target,method,0);
  Header('Cache-Control','private, no-store')(target,method,descriptor);
  ApiOperation({operationId:operation})(target,method,descriptor);
  ApiResponse({status:verb===Post?201:200,schema:json(result)})(target,method,descriptor);
  for(const name of ['kind','id','term']) if(path.includes(':'+name)) ApiParam({name,type:String})(target,method,descriptor);
  if(method==='synonyms') ApiQuery({name:'cursor',type:String,required:false})(target,method,descriptor);
  if(input) ApiBody({schema:json(input)})(target,method,descriptor);
  for(const status of [400,401,403,404]) ApiResponse({
    status,content:{'application/problem+json':{schema:problemSchema}},
  })(target,method,descriptor);
}
route('taxonomy',Get,'taxonomy','listStaffTaxonomy',taxonomyEntries);
route('taxonomySave',Put,'taxonomy/:kind/:id','saveStaffTaxonomy',taxonomyEntry,taxonomyUpdate);
route('synonyms',Get,'synonyms','listStaffSynonyms',synonymPage);
route('synonymSave',Put,'synonyms/:term','saveStaffSynonym',toolsResult,synonymValues);
route('synonymDelete',Delete,'synonyms/:term','deleteStaffSynonym',toolsResult);
route('synonymsApply',Post,'synonyms/apply','applyStaffSynonyms',toolsResult);
route('cache',Post,'tools/search-cache','clearStaffSearchCache',toolsResult);
route('queues',Get,'tools/queues','getStaffQueues',queueOverview);
