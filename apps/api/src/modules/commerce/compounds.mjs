import {createHash} from 'node:crypto';
import {ForbiddenError} from '@casl/ability';
import {ConflictException,NotFoundException} from '@nestjs/common';
import {compoundDetail,compoundLeadPage,compoundLeadReceipt} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';
import {publicPropertyEligibility} from '../properties/index.mjs';
import {privateInputHash} from './plans.mjs';

/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').compoundLeadInput>} LeadInput */
/** @typedef {import('zod').infer<typeof import('@makani/validation').compoundLeadChange>} LeadChange */

/** @type {Record<string, string[]>} */
const allowed={
  NEW:['CONTACTED'], CONTACTED:['QUALIFIED','CLOSED_LOST'], QUALIFIED:['ASSIGNED_TO_PARTNER','CLOSED_WON','CLOSED_LOST'],
  ASSIGNED_TO_PARTNER:['CLOSED_WON','CLOSED_LOST'], CLOSED_WON:[], CLOSED_LOST:[],
};
const activeLocation='c.is_active AND ci.is_active AND g.is_active';

/** @param {string} slug */
export async function getCompoundPage(slug) {
  ForbiddenError.from(defineAbilityFor(null)).throwUnlessCan('read','CompoundPage');
  const {rows}=await propertyPool.query(`SELECT c.id,c.slug,c.name_ar AS "nameAr",c.name_en AS "nameEn",
    ci.name_ar AS "cityAr",ci.name_en AS "cityEn",c.developer_name AS developer FROM compounds c JOIN cities ci ON ci.id=c.city_id
    JOIN governorates g ON g.id=ci.governorate_id WHERE c.slug=$1 AND ${activeLocation} ORDER BY c.id LIMIT 2`,[slug]);
  if (rows.length!==1) throw new NotFoundException();
  const {rows: units}=await propertyPool.query(`SELECT p.ref,r.content->>'title' AS title,r.price_egp AS "priceEgp",
    min(r.price_egp) OVER () AS "minPrice",max(r.price_egp) OVER () AS "maxPrice"
    FROM properties p JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id JOIN users u ON u.id=p.owner_id
    WHERE ${publicPropertyEligibility} AND r.content #>> '{location,compoundId}'=$1::int::text
    ORDER BY p.id DESC LIMIT 12`,[rows[0].id]);
  return compoundDetail.parse({...rows[0],units,minPrice:units[0]?.minPrice??null,maxPrice:units[0]?.maxPrice??null});
}

/** @param {number} id @param {LeadInput} input @param {string} key */
export function submitCompoundLead(id,input,key) {
  ForbiddenError.from(defineAbilityFor(null)).throwUnlessCan('create','CompoundLead');
  const hash=createHash('sha256').update(key).digest('hex'), requestHash=privateInputHash([id,input]);
  return transaction(async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['compound-lead:'+hash]);
    const {rows:[prior]}=await db.query('SELECT id,status,request_hash FROM compound_leads WHERE key_hash=$1',[hash]);
    if (prior) {
      if (prior.request_hash!==requestHash) throw new ConflictException({code:'IDEMPOTENCY_KEY_REUSED'});
      return compoundLeadReceipt.parse(prior);
    }
    const {rows:[created]}=await db.query(`INSERT INTO compound_leads(compound_id,full_name,phone,budget_egp,unit_type,purpose,key_hash,request_hash)
      SELECT c.id,$2,$3,$4,$5,$6,$7,$8 FROM compounds c JOIN cities ci ON ci.id=c.city_id
      JOIN governorates g ON g.id=ci.governorate_id WHERE c.id=$1 AND ${activeLocation} RETURNING id,status`,
    [id,input.fullName,input.phone,input.budgetEgp??null,input.unitType,input.purpose,hash,requestHash]);
    if (!created) throw new NotFoundException();
    return compoundLeadReceipt.parse(created);
  });
}

/** @param {Actor} actor @param {{cursor?:string,compoundId?:number,budgetMin?:string,budgetMax?:string}} query */
export async function listCompoundLeads(actor,query) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','CompoundLead');
  const {rows}=await propertyPool.query(`SELECT id,compound_id AS "compoundId",full_name AS "fullName",phone,
    budget_egp AS "budgetEgp",unit_type AS "unitType",purpose,status,assignee,note,created_at AS "createdAt"
    FROM compound_leads WHERE ($1::uuid IS NULL OR id<$1) AND ($2::int IS NULL OR compound_id=$2)
      AND ($3::bigint IS NULL OR budget_egp>=$3) AND ($4::bigint IS NULL OR budget_egp<=$4)
    ORDER BY id DESC LIMIT 21`,[query.cursor??null,query.compoundId??null,query.budgetMin??null,query.budgetMax??null]);
  const items=rows.slice(0,20).map(row=>({...row,createdAt:row.createdAt.toISOString()}));
  return compoundLeadPage.parse({items,next:rows.length>20?items.at(-1)?.id:null});
}

/** @param {Actor} actor @param {string} id @param {LeadChange} patch */
export function changeCompoundLead(actor,id,patch) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','CompoundLead');
  return transaction(async db=>{
    const {rows:[existing]}=await db.query('SELECT status FROM compound_leads WHERE id=$1 FOR UPDATE',[id]);
    if (!existing) throw new NotFoundException();
    const statuses=allowed[existing.status] || [];
    if ((patch.status!==existing.status && !statuses.includes(patch.status)) ||
        (patch.status==='ASSIGNED_TO_PARTNER' && !patch.assignee)) throw new ConflictException({code:'COMPOUND_LEAD_STATE'});
    const {rows:[row]}=await db.query('UPDATE compound_leads SET status=$2,assignee=$3,note=$4 WHERE id=$1 RETURNING id,status',
      [id,patch.status,patch.assignee,patch.note]);
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,$2,$3)",[actor.id,'compound_lead.'+patch.status,id]);
    return compoundLeadReceipt.parse(row);
  });
}
