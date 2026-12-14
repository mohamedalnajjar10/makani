import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import {
  adminReindexResponse,
  mapClustersQuery,
  mapClustersResponse,
  publicPropertyDetailResponse,
  searchFacetsResponse,
  searchPropertiesQuery,
  searchPropertiesResponse,
  sitemapEntriesResponse,
} from '@makani/validation';
import {
  authenticate,
  defineAbilityFor,
  IdentityModule,
  IdentityThrottle,
  problemSchema,
  resolveClientIp,
} from '../identity/index.mjs';
import {SearchService} from './service.mjs';

const publicAbility = defineAbilityFor(null);
const refCodeParam = z.string().trim().regex(/^EG-[A-Za-z0-9-]+$/i);
const sitemapQuery = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(10000).default(10000),
});

export class SearchController {
  /**
   * @param {SearchService} service
   * @param {IdentityThrottle} throttle
   */
  constructor(service, throttle) {
    this.service = service;
    this.throttle = throttle;
  }

  /** @param {Record<string, unknown>} rawQuery @param {import('fastify').FastifyRequest} req */
  async properties(rawQuery, req) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', 'Search');
    await this.throttle.check('search:props', resolveClientIp(req), 60, 60);
    const parsed = searchPropertiesQuery.safeParse(rawQuery);
    if (!parsed.success) throw new BadRequestException();
    return this.service.searchProperties(parsed.data);
  }

  /** @param {Record<string, unknown>} rawQuery @param {import('fastify').FastifyRequest} req */
  async facets(rawQuery, req) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', 'Search');
    await this.throttle.check('search:facets', resolveClientIp(req), 60, 60);
    const parsed = searchPropertiesQuery.safeParse(rawQuery);
    if (!parsed.success) throw new BadRequestException();
    return this.service.getFacets(parsed.data);
  }

  /** @param {Record<string, unknown>} rawQuery @param {import('fastify').FastifyRequest} req */
  async mapClusters(rawQuery, req) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', 'Search');
    await this.throttle.check('search:clusters', resolveClientIp(req), 60, 60);
    const parsed = mapClustersQuery.safeParse(rawQuery);
    if (!parsed.success) throw new BadRequestException();
    return this.service.getMapClusters(parsed.data);
  }

  /** @param {string} refCode @param {import('fastify').FastifyReply} reply */
  async detail(refCode, reply) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', 'Search');
    const parsed = refCodeParam.safeParse(refCode);
    if (!parsed.success) throw new BadRequestException();
    const {body, exactArea} = await this.service.getPublicPropertyDetail(parsed.data);
    reply.header('Makani-Area-Sqm', String(exactArea));
    return body;
  }

  /** @param {Record<string, unknown>} rawQuery @param {import('fastify').FastifyRequest} req */
  async sitemap(rawQuery, req) {
    ForbiddenError.from(publicAbility).throwUnlessCan('read', 'Search');
    await this.throttle.check('search:sitemap', resolveClientIp(req), 30, 60);
    const parsed = sitemapQuery.safeParse(rawQuery);
    if (!parsed.success) throw new BadRequestException();
    return this.service.getSitemapEntries(parsed.data.page, parsed.data.pageSize);
  }
}

Controller('v1/search')(SearchController);
Inject(SearchService)(SearchController, undefined, 0);
Inject(IdentityThrottle)(SearchController, undefined, 1);

/**
 * @param {keyof SearchController} method
 * @param {string} path
 * @param {string} operationId
 * @param {z.ZodType} response
 * @param {{withReq?: boolean, param?: string, queryParams?: Array<{name: string, required?: boolean}>}} [opts]
 */
function registerSearchRoute(method, path, operationId, response, opts = {}) {
  const proto = SearchController.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, method);
  if (!descriptor) throw new Error(`Missing SearchController method ${method}`);
  Get(path)(proto, method, descriptor);
  ApiOperation({operationId})(proto, method, descriptor);
  const {$schema, ...schema} = z.toJSONSchema(response, {target: 'openapi-3.0'});
  const headers = method === 'detail' ? {
    'Makani-Area-Sqm': {description: 'Unrounded property area in square metres', schema: {type: 'number' }},
  } : undefined;
  if (method === 'detail') Res({passthrough: true})(proto, method, 1);
  ApiOkResponse({headers, schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (schema)})(proto, method, descriptor);
  for (const status of [400, 404, 410, 429]) {
    ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(proto, method, descriptor);
  }
  if (opts.param) {
    Param(opts.param)(proto, method, 0);
    ApiParam({name: opts.param, type: String, required: true})(proto, method, descriptor);
  } else {
    Query()(proto, method, 0);
    if (opts.withReq) Req()(proto, method, 1);
    for (const q of opts.queryParams || []) {
      ApiQuery({name: q.name, type: String, required: Boolean(q.required)})(proto, method, descriptor);
    }
  }
}

const commonSearchQueryDocs = [
  {name: 'q'}, {name: 'purpose'}, {name: 'category'}, {name: 'gov'}, {name: 'city'},
  {name: 'district'}, {name: 'compound'}, {name: 'priceMin'}, {name: 'priceMax'},
  {name: 'areaMin'}, {name: 'areaMax'}, {name: 'beds'}, {name: 'baths'},
  {name: 'finishing'}, {name: 'furnishing'}, {name: 'rentPeriod'}, {name: 'rentContract'},
  {name: 'isSeasonal'}, {name: 'salePayment'}, {name: 'amenities'}, {name: 'listerType'},
  {name: 'bbox'}, {name: 'lat'}, {name: 'lng'}, {name: 'radiusKm'},
  {name: 'sort'}, {name: 'page'}, {name: 'limit'},
];

registerSearchRoute('properties', 'properties', 'searchProperties', searchPropertiesResponse, {
  withReq: true,
  queryParams: commonSearchQueryDocs,
});
registerSearchRoute('facets', 'facets', 'getSearchFacets', searchFacetsResponse, {
  withReq: true,
  queryParams: commonSearchQueryDocs,
});
registerSearchRoute('mapClusters', 'map-clusters', 'getSearchMapClusters', mapClustersResponse, {
  withReq: true,
  queryParams: [{name: 'bbox', required: true}, {name: 'zoom'}, ...commonSearchQueryDocs.filter(q => q.name !== 'bbox')],
});
registerSearchRoute('detail', 'properties/:refCode', 'getSearchPropertyDetail', publicPropertyDetailResponse, {
  param: 'refCode',
});
registerSearchRoute('sitemap', 'sitemap', 'getSearchSitemap', sitemapEntriesResponse, {
  withReq: true,
  queryParams: [{name: 'page'}, {name: 'pageSize'}],
});

export class AdminSearchController {
  /** @param {SearchService} service */
  constructor(service) {
    this.service = service;
  }

  /** @param {{headers: {authorization?: string}}} request */
  async reindex(request) {
    const actor = await authenticate(request.headers.authorization, this.service.source.pool);
    ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage', 'Search');
    return this.service.adminReindex();
  }
}

Controller('v1/admin/search')(AdminSearchController);
Inject(SearchService)(AdminSearchController, undefined, 0);
const reindexDesc = Object.getOwnPropertyDescriptor(AdminSearchController.prototype, 'reindex');
if (!reindexDesc) throw new Error('Missing reindex handler');
Post('reindex')(AdminSearchController.prototype, 'reindex', reindexDesc);
HttpCode(200)(AdminSearchController.prototype, 'reindex', reindexDesc);
Req()(AdminSearchController.prototype, 'reindex', 0);
ApiOperation({operationId: 'postAdminSearchReindex'})(AdminSearchController.prototype, 'reindex', reindexDesc);
const {$schema, ...reindexSchema} = z.toJSONSchema(adminReindexResponse, {target: 'openapi-3.0'});
ApiOkResponse({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (reindexSchema)})(AdminSearchController.prototype, 'reindex', reindexDesc);
for (const status of [401, 403]) {
  ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(AdminSearchController.prototype, 'reindex', reindexDesc);
}

export class SearchModule {}
Module({
  imports: [IdentityModule],
  controllers: [SearchController, AdminSearchController],
  providers: [
    {provide: SearchService, useFactory: () => new SearchService()},
  ],
  exports: [SearchService],
})(SearchModule);

export {SearchService} from './service.mjs';
export {MeilisearchClient, PROPERTIES_INDEX_SETTINGS, buildMeilisearchDocument} from './meilisearch.mjs';
export {discoveryMatcher, PropertySearchSource} from './source.mjs';
export {SearchCache} from './cache.mjs';
export {SearchIndexer} from './indexer.mjs';
export {applyNextSearchSetting,restoreAppliedSynonyms} from './settings-worker.mjs';
