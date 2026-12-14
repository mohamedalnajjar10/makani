import {BadRequestException,Body,ConflictException,Controller,Header,Headers,Inject,NotFoundException,Post} from '@nestjs/common';
import {ApiBody,ApiOperation,ApiResponse} from '@nestjs/swagger';
import {ForbiddenError} from '@casl/ability';
import {locationAliasInput,locationMergeInput,normalizeLocation,toolsResult} from '@makani/validation';
import {z} from 'zod';
import {authenticate,defineAbilityFor,problemSchema} from '../identity/index.mjs';
import {propertyPool,transaction} from '../properties/index.mjs';
import {ReferenceRepository} from './repository.mjs';

const tables={governorate:'governorates',city:'cities',district:'districts',compound:'compounds'};
/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parse(schema,input) {
  const result=schema.safeParse(input);
  if(!result.success) throw new BadRequestException();
  return result.data;
}

/** @param {string|undefined} header */
async function staff(header) {
  const actor=await authenticate(header,propertyPool);
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Location');
  return actor;
}

export class CurationController {
  /** @param {ReferenceRepository} repository */
  constructor(repository) {
    this.repository = repository;
  }

  /** @param {string} header @param {unknown} body */
  async addAlias(header,body) {
    const actor=await staff(header),input=parse(locationAliasInput,body);
    const normalized=normalizeLocation(input.alias);
    if(!normalized) throw new BadRequestException();
    return transaction(async db=>{
      const table=tables[input.kind];
      if(!(await db.query(`SELECT 1 FROM ${table} WHERE id=$1 AND is_active FOR SHARE`,[input.id])).rowCount) throw new NotFoundException();
      const result=await db.query(`INSERT INTO location_aliases(${input.kind}_id,alias,alias_normalized,locale,kind)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[input.id,input.alias,normalized,input.locale,input.aliasKind]);
      if(result.rowCount) await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'reference.alias_added',md5($2)::uuid)",
        [actor.id,input.kind+':'+input.id]);
      return toolsResult.parse({accepted:true});
    });
  }

  /** @param {string} header @param {unknown} body */
  async merge(header,body) {
    const actor=await staff(header),input=parse(locationMergeInput,body),table=tables[input.kind];
    return transaction(async db=>{
      const {rows}=await db.query(`SELECT * FROM ${table} WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE`,[[input.source,input.target]]);
      const source=rows.find(row=>row.id===input.source), target=rows.find(row=>row.id===input.target);
      if(!source||!target?.is_active) throw new NotFoundException();
      if(!source.is_active) throw new ConflictException();
      if(source.city_id!==target.city_id||(input.kind==='compound'&&source.district_id!==target.district_id)) throw new ConflictException();
      const key=input.kind+'Id';
      // Check exact JSONB location field (and tail of areaIds past [gov, city]) to avoid gov/city ID collisions (F-34).
      const used=await db.query(`SELECT 1 FROM property_revisions WHERE
        (content #>> ARRAY['location',$2::text])=$1::text
        OR ($2::text = 'districtId' AND (public_location->'areaIds'->>2) = $1::text AND (content #>> '{location,compoundId}') IS NULL)
        OR ($2::text = 'compoundId' AND ((public_location->'areaIds'->>3) = $1::text OR ((public_location->'areaIds'->>2) = $1::text AND (content #>> '{location,districtId}') IS NULL)))
        LIMIT 1`,[source.id,key]);
      const children=await db.query(input.kind==='district'
        ? 'SELECT 1 FROM compounds WHERE district_id=$1 LIMIT 1' : 'SELECT 1 FROM compound_leads WHERE compound_id=$1 LIMIT 1',[source.id]);
      if(used.rowCount||children.rowCount) throw new ConflictException({code:'LOCATION_HAS_REFERENCES'});
      const column=input.kind+'_id';
      await db.query(`INSERT INTO location_aliases(${column},alias,alias_normalized,locale,kind)
        SELECT $2,alias,alias_normalized,locale,kind FROM location_aliases WHERE ${column}=$1
        ON CONFLICT DO NOTHING`,[source.id,target.id]);
      for(const [locale,value] of [['ar',source.name_ar],['en',source.name_en],['en',source.slug]]) {
        await db.query(`INSERT INTO location_aliases(${column},alias,alias_normalized,locale,kind)
          VALUES ($1,$2,$3,$4,'SPELLING') ON CONFLICT DO NOTHING`,[target.id,value,normalizeLocation(value),locale]);
      }
      await db.query(`UPDATE ${table} SET is_active=false WHERE id=$1`,[source.id]);
      await db.query("INSERT INTO audit_logs(actor_id,event,resource_id,changes) VALUES ($1,'reference.location_merged',md5($2)::uuid,$3)",
        [actor.id,input.kind+':'+source.id,{before:{source:source.id},after:{target:target.id}}]);
      await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('reference.location_updated',md5($1)::uuid,$2)",
        [input.kind+':'+source.id,{schemaVersion:1,kind:input.kind,source:source.id,target:target.id}]);
      return toolsResult.parse({accepted:true});
    }).then(result => {
      this.repository.invalidateCache();
      return result;
    });
  }
}
Controller('v1/admin/locations')(CurationController);
Inject(ReferenceRepository)(CurationController, undefined, 0);
/** @param {'addAlias'|'merge'} name @param {string} path @param {string} operation @param {z.ZodType} input */
function route(name,path,operation,input) {
  const proto=CurationController.prototype, descriptor=Object.getOwnPropertyDescriptor(proto,name);
  if(!descriptor) throw new Error('Missing location curation operation');
  Post(path)(proto,name,descriptor);
  Headers('authorization')(proto,name,0);
  Body()(proto,name,1);
  Header('Cache-Control','private, no-store')(proto,name,descriptor);
  ApiOperation({operationId:operation})(proto,name,descriptor);
  const {$schema:unused,...schema}=z.toJSONSchema(input,{target:'openapi-3.0',io:'input'});
  void unused;
  ApiBody({schema:/** @type {import('@nestjs/swagger').SchemaObject} */(schema)})(proto,name,descriptor);
  ApiResponse({status:201,schema:{type:'object',properties:{accepted:{type:'boolean'}},required:['accepted']}})(proto,name,descriptor);
  for(const status of [400,401,403,404,409]) ApiResponse({status,content:{'application/problem+json':{schema:problemSchema}}})(proto,name,descriptor);
}
route('addAlias','aliases','addStaffLocationAlias',locationAliasInput);
route('merge','merge','mergeStaffLocation',locationMergeInput);
