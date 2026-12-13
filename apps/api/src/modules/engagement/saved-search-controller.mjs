import {BadRequestException, Body, Controller, Delete, Get, Header, Headers, Param, Patch, Post, Query} from '@nestjs/common';
import {ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {z} from 'zod';
import {favoriteCursor, savedSearchId, savedSearchKey, savedSearchPage, savedSearchPatch, savedSearchResponse, savedSearchSettings} from '@makani/validation';
import {authenticate, problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {createSavedSearch, deleteSavedSearch, getSavedSearch, listSavedSearches, patchSavedSearch} from './saved-searches.mjs';

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

export class SavedSearchController {
  /** @param {string | undefined} header @param {unknown} cursor */
  async list(header, cursor) {
    const actor = await authenticate(header, propertyPool);
    return listSavedSearches(actor, parse(favoriteCursor, cursor));
  }

  /** @param {string | undefined} header @param {unknown} id */
  async get(header, id) {
    const actor = await authenticate(header, propertyPool);
    return getSavedSearch(actor, parse(savedSearchId, id));
  }

  /** @param {string | undefined} header @param {unknown} body @param {unknown} key */
  async create(header, body, key) {
    const actor = await authenticate(header, propertyPool);
    return createSavedSearch(actor, parse(savedSearchSettings, body), parse(savedSearchKey, key));
  }

  /** @param {string | undefined} header @param {unknown} id @param {unknown} body */
  async patch(header, id, body) {
    const actor = await authenticate(header, propertyPool);
    return patchSavedSearch(actor, parse(savedSearchId, id), parse(savedSearchPatch, body));
  }

  /** @param {string | undefined} header @param {unknown} id */
  async remove(header, id) {
    const actor = await authenticate(header, propertyPool);
    return deleteSavedSearch(actor, parse(savedSearchId, id));
  }
}

Controller('v1/me/saved-searches')(SavedSearchController);

/** @param {z.ZodType} input */
function schema(input) {
  const {$schema, ...shape} = z.toJSONSchema(input, {target: 'openapi-3.0'});
  return /** @type {import('@nestjs/swagger').SchemaObject} */ (shape);
}

/**
 * @param {keyof SavedSearchController} method @param {typeof Get} verb @param {string} operationId
 * @param {z.ZodType} response @param {z.ZodType} [body]
 */
function route(method, verb, operationId, response, body) {
  const proto = SavedSearchController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, method);
  if (!descriptor) throw new Error('Unknown saved-search operation');
  const byId = ['get', 'patch', 'remove'].includes(method);
  verb(byId ? ':id' : '')(proto, method, descriptor);
  Header('Cache-Control', 'private, no-store')(proto, method, descriptor);
  Headers('authorization')(proto, method, 0);
  ApiOperation({operationId})(proto, method, descriptor);
  if (byId) {
    Param('id')(proto, method, 1);
    ApiParam({name: 'id', schema: schema(savedSearchId)})(proto, method, descriptor);
  }
  if (method === 'list') {
    Query('cursor')(proto, method, 1);
    ApiQuery({name: 'cursor', required: false, schema: schema(savedSearchId)})(proto, method, descriptor);
  }
  if (method === 'create') {
    Headers('idempotency-key')(proto, method, 2);
    ApiHeader({name: 'Idempotency-Key', required: true, schema: schema(savedSearchKey)})(proto, method, descriptor);
  }
  if (body) {
    Body()(proto, method, byId ? 2 : 1);
    ApiBody({schema: schema(body)})(proto, method, descriptor);
  }
  ApiResponse({status: method === 'create' ? 201 : 200, schema: schema(response)})(proto, method, descriptor);
  for (const status of [400, 401, 403, 404, 409]) {
    ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(proto, method, descriptor);
  }
}

route('list', Get, 'listSavedSearches', savedSearchPage);
route('get', Get, 'getSavedSearch', savedSearchResponse);
route('create', Post, 'createSavedSearch', savedSearchResponse, savedSearchSettings);
route('patch', Patch, 'patchSavedSearch', savedSearchResponse, savedSearchPatch);
route('remove', Delete, 'deleteSavedSearch', z.object({deleted: z.literal(true)}));
