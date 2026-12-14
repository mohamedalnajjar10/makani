import {BadRequestException, Body, Controller, Get, Header, Headers, Module, Param, Patch, Post, Query, Res, StreamableFile} from '@nestjs/common';
import {ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {Readable} from 'node:stream';
import {z} from 'zod';
import {
  editListing, listingCursor, listingDetail, listingMediaSize, listingPage, listingRef, listingStart,
  mediaPreview, ownerTransition, photoIntent, photoRevocation, photoState, photoUpload, propertyVersion, propertyPublisherHistory, publicPropertyV1,
  reviewDecision, reviewLock, reviewVisibility,
} from '@makani/validation';
import {authenticate, problemSchema} from '../identity/index.mjs';
import {createProperty, decideReview, lockReview, moderateVisibility, ownerAction, publisherHistory, readReview, revokePhoto, updateDraft} from './lifecycle.mjs';
import {completeUpload, createIntent, preview} from './media.mjs';
import {readPublic, requirePublicPhoto} from './publication.mjs';
import {detail, listProperties, propertyPool, propertyRow, transaction} from './repository.mjs';
import {readVariant} from './storage.mjs';
export {createDevBuckets} from './storage.mjs';
export {propertyPool, transaction} from './repository.mjs';
export {publicPropertyEligibility} from './publication.mjs';
export const maintainProperties = async () => (await import('./worker.mjs')).maintainProperties();
export const relayPropertyEvent = async () => (await import('./worker.mjs')).relayPropertyEvent();

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema,input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException({code:'INVALID_PROPERTY_INPUT'});
  return result.data;
}
const uuid = z.uuid();
const completeResponse = z.object({status:photoState});
const auth = (/** @type {string | undefined} */ header) => authenticate(header,propertyPool);
const noStore = (/** @type {import('fastify').FastifyReply} */ res) => res.header('Cache-Control','private, no-store');

class PropertiesController {
  /** @param {string} header @param {unknown} body @param {string | undefined} key */
  async create(header,body,key) {
    return createProperty(await auth(header),parse(listingStart,body),parse(z.string().min(1).max(128).optional(),key));
  }
  /** @param {string} header @param {unknown} cursor */
  async list(header,cursor) { return listProperties(await auth(header),parse(listingCursor.optional(),cursor) ?? null); }
  /** @param {string} header @param {unknown} id */
  async read(header,id) {
    const actor = await auth(header);
    const key = parse(uuid,id);
    return transaction(async db => detail(db,await propertyRow(db,key,actor,'owner','share')));
  }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async edit(header,id,body) { return updateDraft(await auth(header),parse(uuid,id),parse(editListing,body)); }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async action(header,id,body) { return ownerAction(await auth(header),parse(uuid,id),parse(ownerTransition,body)); }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async intent(header,id,body) { return createIntent(await auth(header),parse(uuid,id),parse(photoIntent,body)); }
  /** @param {string} header @param {unknown} id @param {unknown} mediaId */
  async complete(header,id,mediaId) { return completeUpload(await auth(header),parse(uuid,id),parse(uuid,mediaId)); }
  /** @param {string} header @param {unknown} mediaId */
  async preview(header,mediaId) { return preview(await auth(header),parse(uuid,mediaId)); }
  /** @param {string} header @param {unknown} id */
  async getReview(header,id) { return readReview(await auth(header),parse(uuid,id)); }
  /** @param {string} header @param {unknown} id */
  async history(header,id) { return propertyPublisherHistory.parse(await publisherHistory(await auth(header),parse(uuid,id))); }
  /** @param {string} header @param {unknown} id @param {unknown} revisionId @param {unknown} body */
  async lock(header,id,revisionId,body) {
    return lockReview(await auth(header),parse(uuid,id),parse(uuid,revisionId),parse(propertyVersion,body).version);
  }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async decide(header,id,body) { return decideReview(await auth(header),parse(uuid,id),parse(reviewDecision,body)); }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async visibility(header,id,body) { return moderateVisibility(await auth(header),parse(uuid,id),parse(reviewVisibility,body)); }
  /** @param {string} header @param {unknown} id @param {unknown} body */
  async revoke(header,id,body) { return revokePhoto(await auth(header),parse(uuid,id),parse(photoRevocation,body)); }
  /** @param {unknown} ref @param {import('fastify').FastifyReply} res */
  async publicListing(ref,res) { noStore(res); return readPublic(parse(listingRef,ref)); }
  /** @param {unknown} id @param {unknown} size @param {import('fastify').FastifyReply} res */
  async publicPhoto(id,size,res) {
    const key = parse(uuid,id);
    await requirePublicPhoto(key);
    const object = await readVariant(key,parse(listingMediaSize,size));
    if (!(object.Body instanceof Readable)) throw new Error('Missing media stream');
    res.header('Cache-Control','public, max-age=3600, s-maxage=86400, stale-while-revalidate=600');
    return new StreamableFile(object.Body,{type:'image/webp',length:object.ContentLength});
  }
}
Controller('v1')(PropertiesController);

/** @param {z.ZodType} schema */
function openApiSchema(schema) {
  const {$schema,...shape} = z.toJSONSchema(schema,{target:'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (shape);
}

/**
 * @typedef {'auth'|'key'|'body'|'cursor'|'reply'|'id'|'mediaId'|'revisionId'|'ref'|'size'} Argument
 * @param {keyof PropertiesController} method @param {string} path @param {string} operationId
 * @param {typeof Get|typeof Post|typeof Patch} verb @param {Argument[]} args
 * @param {z.ZodType | null} response @param {z.ZodType} [body]
 */
function route(method,path,operationId,verb,args,response,body) {
  const proto = PropertiesController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto,method);
  if (!descriptor) throw new Error('Unknown property route');
  verb(path)(proto,method,descriptor);
  Header('Cache-Control','private, no-store')(proto,method,descriptor);
  ApiOperation({operationId})(proto,method,descriptor);
  const status = verb === Post ? 201 : 200;
  ApiResponse({status, ...(response ? {schema:openApiSchema(response)} : {
    content:{'image/webp':{schema:{type:'string',format:'binary'}}},
  })})(proto,method,descriptor);
  for (const failure of [400,401,403,404,409]) {
    ApiResponse({status:failure,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
  if (method === 'publicListing') {
    ApiResponse({status:410,content:{'application/problem+json':{schema:problemSchema}}})(proto,method,descriptor);
  }
  for (const [index,arg] of args.entries()) {
    switch (arg) {
      case 'auth':
        Headers('authorization')(proto,method,index);
        ApiHeader({name:'Authorization',required:true})(proto,method,descriptor);
        break;
      case 'key':
        Headers('idempotency-key')(proto,method,index);
        ApiHeader({name:'Idempotency-Key',required:false})(proto,method,descriptor);
        break;
      case 'body':
        Body()(proto,method,index);
        if (body) ApiBody({schema:openApiSchema(body)})(proto,method,descriptor);
        break;
      case 'cursor':
        Query(arg)(proto,method,index);
        ApiQuery({name:arg,type:String,required:false})(proto,method,descriptor);
        break;
      case 'reply': Res({passthrough:true})(proto,method,index); break;
      default:
        Param(arg)(proto,method,index);
        ApiParam({name:arg,type:String})(proto,method,descriptor);
    }
  }
}

route('create','me/properties','createProperty',Post,['auth','body','key'],listingDetail,listingStart);
route('list','me/properties','listProperties',Get,['auth','cursor'],listingPage);
route('read','me/properties/:id','getProperty',Get,['auth','id'],listingDetail);
route('edit','me/properties/:id','editProperty',Patch,['auth','id','body'],listingDetail,editListing);
route('action','me/properties/:id/actions','actOnProperty',Post,['auth','id','body'],listingDetail,ownerTransition);
route('intent','me/properties/:id/photos','createPropertyPhoto',Post,['auth','id','body'],photoUpload,photoIntent);
route('complete','me/properties/:id/photos/:mediaId/complete','completePropertyPhoto',Post,['auth','id','mediaId'],completeResponse);
route('preview','media/:mediaId/private-url','getPropertyPhotoPreview',Get,['auth','mediaId'],mediaPreview);
route('getReview','admin/properties/:id','getPropertyReview',Get,['auth','id'],listingDetail);
route('history','admin/properties/:id/publisher-history','listPropertyPublisherHistory',Get,['auth','id'],propertyPublisherHistory);
route('lock','admin/properties/:id/revisions/:revisionId/lock','lockPropertyReview',Post,['auth','id','revisionId','body'],reviewLock,propertyVersion);
route('decide','admin/properties/:id/review','decidePropertyReview',Post,['auth','id','body'],listingDetail,reviewDecision);
route('visibility','admin/properties/:id/visibility','moderatePropertyVisibility',Post,['auth','id','body'],listingDetail,reviewVisibility);
route('revoke','admin/properties/:id/photos/revoke','revokePropertyPhoto',Post,['auth','id','body'],listingDetail,photoRevocation);
route('publicListing','public/properties/:ref','getPublicProperty',Get,['ref','reply'],publicPropertyV1);
route('publicPhoto','public/property-media/:id/:size','getPublicPropertyPhoto',Get,['id','size','reply'],null);

export class PropertiesModule {}
Module({controllers:[PropertiesController]})(PropertiesModule);

export {moderateVisibilityInTransaction} from './lifecycle.mjs';
