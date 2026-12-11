import {Controller, Get, Header, Inject, Module, Param, Query} from '@nestjs/common';
import {ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import {amenitiesResponse, attributesResponse, categoriesResponse, locationList, locationMatches} from '@makani/validation';
import {defineAbilityFor, problemSchema} from '../identity/index.mjs';
import {ReferenceRepository} from './repository.mjs';
import {ReferenceService} from './service.mjs';
import {CurationController} from './curation.mjs';
import {AdminLocationController} from './admin.mjs';

const publicAbility = defineAbilityFor(null);

class ReferenceController {
  /** @param {ReferenceService} service */
  constructor(service) { this.service = service; }

  categories() { return this.service.categories(); }
  amenities() { return this.service.amenities(); }
  /** @param {string} slug */
  attributes(slug) { return this.service.attributes(slug); }
  governorates() { return this.service.governorates(); }
  /** @param {string} slug */
  cities(slug) { return this.service.cities(slug); }
  /** @param {string} id */
  districts(id) { return this.service.cityChildren('districts', id); }
  /** @param {string} id */
  compounds(id) { return this.service.cityChildren('compounds', id); }
  /** @param {string} path */
  resolve(path) { return this.service.resolve(path); }
  /** @param {string} query */
  autocomplete(query) { return this.service.autocomplete(query); }
}

Controller('v1')(ReferenceController);
Inject(ReferenceService)(ReferenceController, undefined, 0);

/**
 * @param {keyof ReferenceController} method
 * @param {string} path
 * @param {string} operationId
 * @param {'Location' | 'Category'} subject
 * @param {z.ZodType} response
 * @param {{name: string, query?: boolean}} [input]
 */
function publicRead(method, path, operationId, subject, response, input) {
  const prototype = ReferenceController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, method);
  if (!descriptor) throw new Error(`Missing controller method ${method}`);
  const handle = descriptor.value;
  descriptor.value = function (/** @type {unknown[]} */ ...args) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', subject);
    return handle.apply(this, args);
  };
  Object.defineProperty(prototype, method, descriptor);

  Get(path)(prototype, method, descriptor);
  Header('Cache-Control', 'public, max-age=60, s-maxage=3600, stale-while-revalidate=60')(prototype, method, descriptor);
  ApiOperation({operationId})(prototype, method, descriptor);
  const {$schema, ...schema} = z.toJSONSchema(response, {target: 'openapi-3.0'});
  ApiOkResponse({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (schema)})(prototype, method, descriptor);
  if (!input) return;

  for (const status of [400, 404]) {
    ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(prototype, method, descriptor);
  }
  const decorator = input.query ? Query : Param;
  const documentation = input.query ? ApiQuery : ApiParam;
  decorator(input.name)(prototype, method, 0);
  documentation({name: input.name, type: String, required: true})(prototype, method, descriptor);
}

publicRead('categories', 'categories', 'getCategories', 'Category', categoriesResponse);
publicRead('amenities', 'amenities', 'getAmenities', 'Category', amenitiesResponse);
publicRead('attributes', 'categories/:slug/attributes-schema', 'getCategoryAttributes', 'Category', attributesResponse, {name: 'slug'});
publicRead('governorates', 'locations/governorates', 'getGovernorates', 'Location', locationList);
publicRead('cities', 'locations/governorates/:slug/cities', 'getCities', 'Location', locationList, {name: 'slug'});
publicRead('districts', 'locations/cities/:id/districts', 'getDistricts', 'Location', locationList, {name: 'id'});
publicRead('compounds', 'locations/cities/:id/compounds', 'getCompounds', 'Location', locationList, {name: 'id'});
publicRead('resolve', 'locations/resolve', 'resolveLocation', 'Location', locationMatches, {name: 'path', query: true});
publicRead('autocomplete', 'locations/autocomplete', 'autocompleteLocations', 'Location', locationMatches, {name: 'q', query: true});

export class ReferenceModule {}
Module({
  controllers: [ReferenceController, AdminLocationController, CurationController],
  providers: [ReferenceRepository, {provide: ReferenceService, inject: [ReferenceRepository],
    useFactory: (/** @type {ReferenceRepository} */ repository) => new ReferenceService(repository)}],
})(ReferenceModule);
