import {BadRequestException, ConflictException, Controller, Inject, Put, Req, UnauthorizedException} from '@nestjs/common';
import {ApiBody, ApiOperation, ApiOkResponse, ApiParam, ApiResponse} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {z} from 'zod';
import {adminLocationInput, adminLocationResult, locationKind, normalizeLocation, referenceId} from '@makani/validation';
import {authenticate, defineAbilityFor, problemSchema} from '../identity/index.mjs';
import {transact} from '../../database.mjs';
import {ReferenceRepository} from './repository.mjs';

const relations = {
  governorate: {table: 'governorates', parent: 'sort_order'},
  city: {table: 'cities', parent: 'governorate_id'},
  district: {table: 'districts', parent: 'city_id'},
  compound: {table: 'compounds', parent: 'city_id'},
};

/** @typedef {z.output<typeof adminLocationInput>} LocationInput */

class AdminLocationService {
  /** @param {ReferenceRepository} repository */
  constructor(repository) { this.repository = repository; }

  /** @param {import('pg').QueryResultRow} actor @param {LocationInput} input @param {number} id */
  async put(actor, input, id) {
    const {table, parent} = relations[input.kind];
    if (input.kind === 'governorate' && id > 32767) throw new BadRequestException();
    const parentId = input.kind === 'governorate' ? input.sortOrder : input.parentId;
    const params = [id, input.slug, input.nameAr, input.nameEn, input.active, parentId,
      input.center?.longitude ?? null, input.center?.latitude ?? null];
    const extra = input.kind === 'compound' ? ', district_id' : '';
    const extraBind = input.kind === 'compound' ? ', $9' : '';
    const extraUpdate = input.kind === 'compound' ? ', district_id = EXCLUDED.district_id' : '';
    if (input.kind === 'compound') params.push(input.districtId ?? null);

    try {
      await transact(this.repository.pool, async client => {
        const {rows: [account]} = await client.query("SELECT id, role, status FROM users WHERE id = $1 AND status = 'ACTIVE' AND token_version = $2 FOR UPDATE",
          [actor.id, actor.token_version]);
        if (!account) throw new UnauthorizedException();
        ForbiddenError.from(defineAbilityFor(account)).throwUnlessCan('manage', 'Location');
        await client.query(`
          INSERT INTO ${table} (id, slug, name_ar, name_en, is_active, ${parent}, center${extra})
          VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7,$8),4326)::geography${extraBind})
          ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en,
            is_active = EXCLUDED.is_active, ${parent} = EXCLUDED.${parent}, center = EXCLUDED.center${extraUpdate}
        `, params);
        await client.query(`
          INSERT INTO location_aliases (${input.kind}_id, alias, alias_normalized, locale, kind)
          VALUES ($1,$2,$3,'ar','SPELLING'), ($1,$4,$5,'en','TRANSLATION') ON CONFLICT DO NOTHING
        `, [id, input.nameAr, normalizeLocation(input.nameAr), input.nameEn, normalizeLocation(input.nameEn)]);
        await client.query(`
          INSERT INTO audit_logs (actor_id, event, resource_id)
          VALUES ($1, 'reference.location_curated', md5($2)::uuid)
        `, [actor.id, `location:${input.kind}:${id}`]);
        await client.query(`
          INSERT INTO outbox_events (event, aggregate_id, payload)
          VALUES ('reference.location_updated', md5($1)::uuid, $2)
        `, [`location:${input.kind}:${id}`, {schemaVersion: 1, kind: input.kind, id}]);
      });
      this.repository.invalidateCache();
      return adminLocationResult.parse({id, ...input});
    } catch (error) {
      const code = /** @type {import('pg').DatabaseError} */ (error).code;
      if (code === '23503' || code === '23505') throw new ConflictException();
      throw error;
    }
  }
}

export class AdminLocationController {
  /** @param {ReferenceRepository} repository */
  constructor(repository) {
    this.repository = repository;
    this.service = new AdminLocationService(repository);
  }

  /** @param {{headers: {authorization?: string}, params: {kind: string, id: string}, body: unknown}} request */
  async put(request) {
    const actor = await authenticate(request.headers.authorization, this.repository.pool);
    ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage', 'Location');
    const kind = locationKind.safeParse(request.params.kind);
    const id = referenceId.safeParse(request.params.id);
    if (!kind.success || !id.success || typeof request.body !== 'object' || !request.body) throw new BadRequestException();
    const input = adminLocationInput.safeParse({...request.body, kind: kind.data});
    if (!input.success) throw new BadRequestException();
    return this.service.put(actor, input.data, id.data);
  }
}

Controller('v1/admin/locations')(AdminLocationController);
Inject(ReferenceRepository)(AdminLocationController, undefined, 0);
const descriptor = Object.getOwnPropertyDescriptor(AdminLocationController.prototype, 'put');
if (!descriptor) throw new Error('Missing location mutation handler');
Put(':kind/:id')(AdminLocationController.prototype, 'put', descriptor);
Req()(AdminLocationController.prototype, 'put', 0);
ApiOperation({operationId: 'putAdminLocation'})(AdminLocationController.prototype, 'put', descriptor);
ApiParam({name: 'kind', type: String})(AdminLocationController.prototype, 'put', descriptor);
ApiParam({name: 'id', type: String})(AdminLocationController.prototype, 'put', descriptor);

const {$schema, ...result} = z.toJSONSchema(adminLocationResult, {target: 'openapi-3.0'});
const {$schema: SchemaInput, ...body} = z.toJSONSchema(adminLocationInput, {target: 'openapi-3.0'});
ApiBody({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (body)})(AdminLocationController.prototype, 'put', descriptor);
ApiOkResponse({schema: /** @type {import('@nestjs/swagger').SchemaObject} */ (result)})(AdminLocationController.prototype, 'put', descriptor);
for (const status of [400, 401, 403, 409]) {
  ApiResponse({status, content: {'application/problem+json': {schema: problemSchema}}})(AdminLocationController.prototype, 'put', descriptor);
}
