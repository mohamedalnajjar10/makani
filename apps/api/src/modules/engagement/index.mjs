import {BadRequestException, Controller, Delete, Get, Header, Headers, Module, Param, Put, Query} from '@nestjs/common';
import {ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {favoriteCursor, favoritePage, favoritePropertyId, favoriteState} from '@makani/validation';
import {z} from 'zod';
import {authenticate, problemSchema} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';
import {deleteFavorite, getFavorite, listFavorites, putFavorite} from './favorites.mjs';
import {StaffSettingsController} from './staff-settings-controller.mjs';
import {StaffOverviewController} from './staff-overview-controller.mjs';
import {ReportingController} from './reporting-controller.mjs';
import {ViewingsController} from './viewings-controller.mjs';
import {ContactController} from './contact-controller.mjs';
import {SavedSearchController} from './saved-search-controller.mjs';

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

class FavoritesController {
  /** @param {string | undefined} authorization @param {unknown} cursor */
  async list(authorization, cursor) {
    return listFavorites(await authenticate(authorization, propertyPool), parse(favoriteCursor, cursor));
  }

  /** @param {string | undefined} authorization @param {unknown} id */
  async get(authorization, id) {
    return getFavorite(await authenticate(authorization, propertyPool), parse(favoritePropertyId, id));
  }

  /** @param {string | undefined} authorization @param {unknown} id */
  async put(authorization, id) {
    return putFavorite(await authenticate(authorization, propertyPool), parse(favoritePropertyId, id));
  }

  /** @param {string | undefined} authorization @param {unknown} id */
  async remove(authorization, id) {
    return deleteFavorite(await authenticate(authorization, propertyPool), parse(favoritePropertyId, id));
  }
}

Controller('v1/me/favorites')(FavoritesController);

/** @param {keyof FavoritesController} method @param {typeof Get} verb @param {string} operationId */
function register(method, verb, operationId) {
  const proto = FavoritesController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, method);
  if (!descriptor) throw new Error('Unknown favorite operation');
  const list = method === 'list';
  verb(list ? '' : ':propertyId')(proto, method, descriptor);
  Header('Cache-Control', 'private, no-store')(proto, method, descriptor);
  Headers('authorization')(proto, method, 0);
  if (list) {
    Query('cursor')(proto, method, 1);
    ApiQuery({name: 'cursor', required: false, schema: {type: 'string', format: 'uuid'}})(proto, method, descriptor);
  } else {
    Param('propertyId')(proto, method, 1);
    ApiParam({name: 'propertyId', schema: {type: 'string', format: 'uuid'}})(proto, method, descriptor);
  }
  ApiOperation({operationId})(proto, method, descriptor);
  const {$schema, ...schema} = z.toJSONSchema(list ? favoritePage : favoriteState, {target: 'openapi-3.0'});
  ApiResponse({status: 200, schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (schema)})(proto, method, descriptor);
  for (const status of [400, 401, 403, 404]) {
    ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(proto, method, descriptor);
  }
}

register('list', Get, 'listFavorites');
register('get', Get, 'getFavorite');
register('put', Put, 'putFavorite');
register('remove', Delete, 'deleteFavorite');

export class EngagementModule {}
Module({controllers: [FavoritesController, SavedSearchController, ContactController, ViewingsController, ReportingController, StaffOverviewController, StaffSettingsController]})(EngagementModule);

export {consumePublication} from './alert-matching.mjs';
export {deliverSavedSearchMail} from './alert-mail.mjs';
export {mailpitTransport} from './mailpit.mjs';
export {configuredEmailTransport, httpEmailTransport} from './email-transport.mjs';
export {deliverViewingNotice} from './viewing-mail.mjs';
export {deliverReportWarning} from './report-mail.mjs';

export {localInbox} from './local-inbox.mjs';
