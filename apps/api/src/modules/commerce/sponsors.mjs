import {ForbiddenError} from '@casl/ability';
import {NotFoundException} from '@nestjs/common';
import {sponsorAdminPage,sponsorSlot} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';

/** @typedef {{gov?:number,city?:number,district?:number,category?:number}} Target */
/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').sponsorInput>} Input */
const fields=`s.*,name_ar AS "nameAr",name_en AS "nameEn",image_url AS "imageUrl",
  target_url AS "targetUrl",starts_at AS "startsAt",ends_at AS "endsAt"`;
const active=`s.active AND s.starts_at<=statement_timestamp() AND s.ends_at>statement_timestamp()`;
const present=(/** @type {import('pg').QueryResultRow} */ row)=>({...row,startsAt:row.startsAt.toISOString(),endsAt:row.endsAt.toISOString()});

/** @param {Target} target */
export async function publicSponsors(target) {
  ForbiddenError.from(defineAbilityFor(null)).throwUnlessCan('read','SponsoredSlot');
  const {rows}=await propertyPool.query(`
    SELECT ${fields} FROM sponsored_slots s WHERE ${active} AND (
      (s.type='HOME_BANNER' AND $1::int IS NULL AND $2::int IS NULL AND $3::int IS NULL AND $4::int IS NULL)
      OR (s.type='AREA_FEATURED' AND (s.gov IS NULL OR s.gov=$1) AND (s.city IS NULL OR s.city=$2)
           AND (s.district IS NULL OR s.district=$3))
      OR (s.type='CATEGORY_SPONSOR' AND s.city=$2 AND s.category=$4 AND (s.gov IS NULL OR s.gov=$1)
           AND (s.district IS NULL OR s.district=$3))
    ) ORDER BY s.priority DESC,s.starts_at,s.id LIMIT 4
  `,[target.gov??null,target.city??null,target.district??null,target.category??null]);
  return sponsorSlot.array().parse(rows.map(present));
}

/** @param {Actor} actor @param {string|undefined} cursor */
export async function staffSponsors(actor,cursor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','SponsoredSlot');
  const {rows}=await propertyPool.query(`WITH selected AS (
      SELECT * FROM sponsored_slots WHERE ($1::uuid IS NULL OR id<$1) ORDER BY id DESC LIMIT 21
    )
    SELECT ${fields},COALESCE(stats.impressions,0)::int AS impressions,COALESCE(stats.clicks,0)::int AS clicks
    FROM selected s LEFT JOIN LATERAL (
      SELECT SUM(impressions) AS impressions,SUM(clicks) AS clicks FROM sponsored_daily
      WHERE slot_id=s.id AND day>=date_trunc('month',statement_timestamp() AT TIME ZONE 'Africa/Cairo')::date
    ) stats ON true ORDER BY s.id DESC`,[cursor??null]);
  return sponsorAdminPage.parse({items:rows.slice(0,20).map(present),next:rows.length>20?rows[19]?.id:null});
}

/** @param {Actor} actor @param {string} id @param {Input} input */
export function saveSponsor(actor,id,input) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','SponsoredSlot');
  return transaction(async db=>{
    const {rows:[saved]}=await db.query(`WITH updated AS (
      INSERT INTO sponsored_slots(id,type,gov,city,district,category,name_ar,name_en,image_url,target_url,starts_at,ends_at,priority,active,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT(id) DO UPDATE SET type=EXCLUDED.type,gov=EXCLUDED.gov,city=EXCLUDED.city,district=EXCLUDED.district,
        category=EXCLUDED.category,name_ar=EXCLUDED.name_ar,name_en=EXCLUDED.name_en,image_url=EXCLUDED.image_url,
        target_url=EXCLUDED.target_url,starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,priority=EXCLUDED.priority,active=EXCLUDED.active
      RETURNING *)
      SELECT ${fields} FROM updated s`,[id,input.type,input.gov,input.city,input.district,input.category,input.nameAr,
      input.nameEn,input.imageUrl,input.targetUrl,input.startsAt,input.endsAt,input.priority,input.active,actor.id]);
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'sponsor.saved',$2)",[actor.id,id]);
    return sponsorSlot.parse(present(saved));
  });
}

/** @param {Actor} actor @param {string} id */
export function stopSponsor(actor,id) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','SponsoredSlot');
  return transaction(async db=>{
    const {rows:[row]}=await db.query(`WITH updated AS (UPDATE sponsored_slots SET active=false WHERE id=$1 RETURNING *)
      SELECT ${fields} FROM updated s`,[id]);
    if(!row) throw new NotFoundException();
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'sponsor.disabled',$2)",[actor.id,id]);
    return sponsorSlot.parse(present(row));
  });
}

/** @param {string} id */
export async function checkSponsor(id) {
  ForbiddenError.from(defineAbilityFor(null)).throwUnlessCan('read','SponsoredSlot');
  if(!(await propertyPool.query(`SELECT 1 FROM sponsored_slots s WHERE id=$1 AND ${active}`,[id])).rowCount) throw new NotFoundException();
}
