import {GENERAL_SEARCH_SYNONYMS} from '@makani/validation';
import {propertyPool,transaction} from '../properties/index.mjs';

/** @param {import('./service.mjs').SearchService} service */
export function applyNextSearchSetting(service) {
  return transaction(async db=>{
    const {rows:[row]}=await db.query(`SELECT id,event FROM outbox_events
      WHERE event IN ('search.synonyms_apply','search.cache_invalidate') AND processed_at IS NULL
      ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if(!row) return false;
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('search.synonyms',0))");
    if(row.event==='search.synonyms_apply') {
      const {rows}=await db.query('SELECT term,"values" FROM search_synonyms WHERE active ORDER BY term');
      const synonyms={...GENERAL_SEARCH_SYNONYMS,...Object.fromEntries(rows.map(item=>[item.term,item.values]))};
      await service.meili.setSynonyms(synonyms);
      await db.query('UPDATE outbox_events SET payload=payload||jsonb_build_object(\'synonyms\',$2::jsonb) WHERE id=$1',[row.id,synonyms]);
    }
    await service.cache.invalidateAll();
    await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1',[row.id]);
    return true;
  });
}

/** @param {import('./service.mjs').SearchService} service @param {string} [indexName] */
export async function restoreAppliedSynonyms(service,indexName) {
  const {rows:[last]}=await propertyPool.query(`SELECT payload->'synonyms' AS synonyms FROM outbox_events
    WHERE event='search.synonyms_apply' AND processed_at IS NOT NULL AND payload ? 'synonyms'
    ORDER BY processed_at DESC,id DESC LIMIT 1`);
  if(last?.synonyms) await service.meili.setSynonyms(last.synonyms,indexName);
}
