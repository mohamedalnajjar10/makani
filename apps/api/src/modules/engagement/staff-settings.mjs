import {ForbiddenError} from '@casl/ability';
import {BadRequestException,NotFoundException} from '@nestjs/common';
import {synonymPage,taxonomyEntries,taxonomyEntry,toolsResult,queueOverview} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';

/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').taxonomyUpdate>} Settings */

const columns=`id,name_ar AS "nameAr",name_en AS "nameEn",is_active AS active,sort_order AS "order"`;
const permissions=(/** @type {Actor} */ actor)=>ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','StaffSettings');

/** @param {Actor} actor */
export async function listTaxonomy(actor) {
  permissions(actor);
  const {rows}=await propertyPool.query(`
    SELECT ${columns},'category' AS kind,allowed_purposes::text[] AS purposes FROM categories
    UNION ALL SELECT ${columns},'amenity',NULL FROM amenities ORDER BY kind,"order",id
  `);
  return taxonomyEntries.parse(rows);
}

/** @param {Actor} actor @param {'category'|'amenity'} kind @param {number} id @param {Settings} input */
export function saveTaxonomy(actor,kind,id,input) {
  permissions(actor);
  const category=kind==='category', table=category?'categories':'amenities';
  if(!category&&input.purposes) throw new BadRequestException();
  const returning=columns+(category?',allowed_purposes::text[] AS purposes':',NULL AS purposes');
  return transaction(async db=>{
    const {rows:[prior]}=await db.query(`SELECT ${returning} FROM ${table} WHERE id=$1 FOR UPDATE`,[id]);
    if(!prior) throw new NotFoundException();
    const {rows:[row]}=await db.query(`UPDATE ${table} SET is_active=$2,sort_order=$3${category?',allowed_purposes=COALESCE($4,allowed_purposes)':''}
      WHERE id=$1 RETURNING ${returning}`,[id,input.active,input.order,...(category?[input.purposes??null]:[])]);
    await db.query(`INSERT INTO audit_logs(actor_id,event,resource_id,changes)
      VALUES ($1,$2,md5($3)::uuid,$4)`,[actor.id,'taxonomy.'+kind,kind+':'+id,{before:prior,after:row}]);
    await db.query(`INSERT INTO outbox_events(event,aggregate_id,payload)
      VALUES ('reference.taxonomy_updated',md5($1)::uuid,$2)`,[kind+':'+id,{schemaVersion:1,kind,id}]);
    return taxonomyEntry.parse({...row,kind});
  });
}

/** @param {Actor} actor @param {string|null} cursor */
export async function listSynonyms(actor,cursor) {
  permissions(actor);
  const {rows}=await propertyPool.query(`SELECT term,"values" FROM search_synonyms WHERE active
    AND ($1::text IS NULL OR term>$1) ORDER BY term LIMIT 21`,[cursor]);
  return synonymPage.parse({items:rows.slice(0,20),next:rows.length>20?rows[19].term:null});
}

/** @param {Actor} actor @param {string} term @param {string[]} values */
export function changeSynonym(actor,term,values) {
  permissions(actor);
  return transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('search.synonyms',0))");
    const {rows:[existing]}=await db.query('SELECT term,"values" FROM search_synonyms WHERE term=$1 AND active',[term]);
    if(values.length) {
      const normalized=[...new Set(values)].filter(value=>value!==term);
      if(!normalized.length) throw new BadRequestException();
      await db.query(`INSERT INTO search_synonyms(term,"values",active) VALUES ($1,$2,true)
        ON CONFLICT(term) DO UPDATE SET "values"=EXCLUDED."values",active=true`,[term,normalized]);
    } else {
      if(!existing) throw new NotFoundException();
      await db.query('UPDATE search_synonyms SET active=false WHERE term=$1',[term]);
    }
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id,changes) VALUES ($1,'search.synonym_changed',md5($2)::uuid,$3)",
      [actor.id,term,{before:existing??null,after:values.length?{term,values}:null}]);
    return toolsResult.parse({accepted:true});
  });
}

/** @param {Actor} actor @param {'search.synonyms_apply'|'search.cache_invalidate'} event */
export function queueSearchSetting(actor,event) {
  permissions(actor);
  return transaction(async db=>{
    await db.query('INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ($1,$2,\'{"schemaVersion":1}\')',[event,actor.id]);
    await db.query('INSERT INTO audit_logs(actor_id,event) VALUES ($1,$2)',[actor.id,event+'.queued']);
    return toolsResult.parse({accepted:true});
  });
}

/** @param {Actor} actor */
export async function queueStatuses(actor) {
  permissions(actor);
  const {rows}=await propertyPool.query(`SELECT event,count(*)::int FROM outbox_events
    WHERE processed_at IS NULL GROUP BY event ORDER BY event LIMIT 100`);
  return queueOverview.parse({pending:rows});
}
