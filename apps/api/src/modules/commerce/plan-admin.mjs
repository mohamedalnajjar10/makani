import {ForbiddenError,subject} from '@casl/ability';
import {ConflictException,NotFoundException} from '@nestjs/common';
import {plan} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';
import {credit,expireAssignment,matchesPrivateInputHash,planColumns,presentAssignment,privateInputHash} from './plans.mjs';

/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').planEditor>} Definition */
/** @typedef {import('zod').infer<typeof import('@makani/validation').assignmentChange>} Change */
/** @typedef {import('zod').infer<typeof import('@makani/validation').featureRequest>} Feature */

const statuses=['ACTIVE','EXPIRED','REVOKED'];
/** @param {Actor} actor */
export async function listStaffPlans(actor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Plan');
  const {rows}=await propertyPool.query(`SELECT ${planColumns},p.is_active AS active FROM plans p ORDER BY code`);
  return rows.map(row=>({...plan.parse(row),active:row.active}));
}

/** @param {Actor} actor @param {string} code @param {Definition} input */
export function updatePlanCatalog(actor,code,input) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Plan');
  if(code==='FREE'&&(!input.active||input.displayPriceEgp!=='0')) throw new ConflictException({code:'FREE_PLAN_REQUIRED'});
  return transaction(async db=>{
    const {rows:[row]}=await db.query(`WITH p AS (
      INSERT INTO plans(code,name_ar,name_en,display_price_egp,duration_days,listing_slots,feature_days,refresh_credits,includes_verified_badge,is_active)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(code) DO UPDATE SET name_ar=EXCLUDED.name_ar,name_en=EXCLUDED.name_en,
      display_price_egp=EXCLUDED.display_price_egp,duration_days=EXCLUDED.duration_days,listing_slots=EXCLUDED.listing_slots,
      feature_days=EXCLUDED.feature_days,refresh_credits=EXCLUDED.refresh_credits,
      includes_verified_badge=EXCLUDED.includes_verified_badge,is_active=EXCLUDED.is_active RETURNING *
    ) SELECT ${planColumns},p.is_active AS active FROM p`,[code,input.nameAr,input.nameEn,input.displayPriceEgp,
      input.durationDays,input.listingSlots,input.featureDays,input.refreshCredits,input.includesVerifiedBadge,input.active]);
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'plan.catalog_saved',$2)",[actor.id,row.id]);
    return {...plan.parse(row),active:row.active};
  });
}

/** @param {Actor} actor @param {string} code */
export function retirePlan(actor,code) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Plan');
  if(code==='FREE') throw new ConflictException({code:'FREE_PLAN_REQUIRED'});
  return transaction(async db=>{
    const {rows:[prior]}=await db.query('SELECT id,is_active FROM plans WHERE code=$1 FOR UPDATE',[code]);
    if(!prior) throw new NotFoundException();
    if(prior.is_active) {
      await db.query('UPDATE plans SET is_active=false WHERE id=$1',[prior.id]);
      await db.query("INSERT INTO audit_logs(actor_id,event,resource_id,changes) VALUES ($1,'plan.catalog_retired',$2,$3)",
        [actor.id,prior.id,{before:{active:true},after:{active:false}}]);
    }
    return {accepted:true};
  });
}

/** @param {Actor} actor @param {string} user @param {string|undefined} cursor */
export async function assignmentHistory(actor,user,cursor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Plan');
  const {rows}=await propertyPool.query(`WITH page AS (
      SELECT a.* FROM user_plan_assignments a WHERE a.user_id=$1 AND ($2::uuid IS NULL OR a.id<$2) ORDER BY a.id DESC LIMIT 21
    ) SELECT page.*, COALESCE(ledger.items,'[]') AS ledger FROM page
    LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('type',credit_type,'entryType',entry_type,'delta',delta,'when',created_at)
      ORDER BY created_at,id) AS items FROM entitlement_ledger WHERE assignment_id=page.id) ledger ON true ORDER BY id DESC`,[user,cursor??null]);
  return {items:rows.slice(0,20).map(row=>({...presentAssignment(row),ledger:row.ledger.map(
    (/** @type {{when:string}} */ item)=>({...item,when:new Date(item.when).toISOString()}))})),next:rows.length>20?rows[19].id:null};
}

/** @param {Actor} actor @param {string} user @param {string} id @param {Change} input @param {string} key */
export function changeAssignment(actor,user,id,input,key) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('manage','Plan');
  return transaction(async db=>{
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user]);
    const {rows:[row]}=await db.query('SELECT *, ends_at <= statement_timestamp() AS expired FROM user_plan_assignments WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,user]);
    if(!row) throw new NotFoundException();
    const activity='assignment.change:'+id+':'+privateInputHash(key);
    const signature=privateInputHash(input);
    await db.query("DELETE FROM idempotency_records WHERE scope='assignment.change' AND key_hash=$1 AND expires_at<=now()",[activity]);
    const {rows:[prior]}=await db.query('SELECT request_hash FROM idempotency_records WHERE scope=$1 AND key_hash=$2',['assignment.change',activity]);
    if(prior) {
      if(!matchesPrivateInputHash(prior.request_hash, input)) throw new ConflictException({code:'IDEMPOTENCY_KEY_REUSED'});
      return presentAssignment(row);
    }
    if(!statuses.includes(row.status)||row.status!=='ACTIVE'||row.expired) throw new ConflictException();
    if(input.action==='REVOKE') {
      await expireAssignment(db,row,'REVOKED',actor.id);
    } else if(input.action==='EXTEND') {
      await db.query('UPDATE user_plan_assignments SET ends_at=ends_at+make_interval(days=>$2) WHERE id=$1',[id,input.days]);
    } else {
      const {rows:[balance]}=await db.query('SELECT COALESCE(sum(delta),0)::int AS amount FROM entitlement_ledger WHERE assignment_id=$1 AND credit_type=$2',[id,input.credit]);
      if(balance.amount+input.delta<0) throw new ConflictException({code:'INSUFFICIENT_ENTITLEMENT'});
      await credit(db,row,input.credit,input.delta,'ADJUST',actor.id,activity);
    }
    await db.query("INSERT INTO idempotency_records(scope,key_hash,request_hash,resource_id,expires_at) VALUES ('assignment.change',$1,$2,$3,now()+interval '48 hours')",
      [activity,signature,id]);
    await db.query('INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,$2,$3)',[actor.id,'plan.'+input.action.toLowerCase(),id]);
    return presentAssignment((await db.query('SELECT * FROM user_plan_assignments WHERE id=$1',[id])).rows[0]);
  });
}

/** @param {Actor} actor @param {string} property @param {Feature} input @param {string} key */
export function featureOwnedListing(actor,property,input,key) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('create',subject('PlanRequest',{userId:actor.id}));
  return transaction(async db=>{
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[actor.id]);
    const owned=await db.query(`SELECT 1 FROM properties WHERE id=$1 AND owner_id=$2 AND status='PUBLISHED'
      AND expires_at>now() FOR UPDATE`,[property,actor.id]);
    if(!owned.rowCount) throw new NotFoundException();
    const scope='plan.feature:'+actor.id;
    const hash=privateInputHash(key), signature=privateInputHash([property,input]);
    await db.query('DELETE FROM idempotency_records WHERE scope=$1 AND key_hash=$2 AND expires_at<=now()',[scope,hash]);
    const {rows:[previous]}=await db.query('SELECT request_hash,resource_id FROM idempotency_records WHERE scope=$1 AND key_hash=$2',[scope,hash]);
    if(previous) {
      if(!matchesPrivateInputHash(previous.request_hash, [property,input])) throw new ConflictException({code:'IDEMPOTENCY_KEY_REUSED'});
      return {id:previous.resource_id};
    }
    if((await db.query("SELECT 1 FROM feature_placements WHERE property_id=$1 AND status='ACTIVE' AND ends_at>now()",[property])).rowCount) {
      throw new ConflictException({code:'FEATURE_ALREADY_ACTIVE'});
    }
    const {rows:[budget]}=await db.query(`SELECT a.*, issued.id AS grant_id FROM user_plan_assignments a
      JOIN LATERAL (
        SELECT id FROM entitlement_ledger
        WHERE assignment_id=a.id AND credit_type='FEATURE_DAYS' AND entry_type IN ('GRANT','ADJUST') AND delta>0
        ORDER BY created_at, id LIMIT 1
      ) issued ON true
      WHERE a.user_id=$1 AND a.status='ACTIVE' AND a.ends_at>=now()+make_interval(days=>$2) AND
        (SELECT COALESCE(sum(delta),0) FROM entitlement_ledger WHERE assignment_id=a.id AND credit_type='FEATURE_DAYS') >= $2
      ORDER BY a.ends_at,a.id LIMIT 1 FOR UPDATE OF a`,[actor.id,input.days]);
    if(!budget) throw new ConflictException({code:'INSUFFICIENT_ENTITLEMENT'});
    await credit(db,budget,'FEATURE_DAYS',-input.days,'CONSUME',actor.id,scope+':'+hash);
    const {rows:[placement]}=await db.query(`INSERT INTO feature_placements(property_id,assignment_id,grant_entry_id,ends_at)
      VALUES ($1,$2,$3,now()+make_interval(days=>$4)) RETURNING id`,[property,budget.id,budget.grant_id,input.days]);
    await db.query(`INSERT INTO idempotency_records(scope,key_hash,request_hash,resource_id,expires_at)
      VALUES ($1,$2,$3,$4,now()+interval '48 hours')`,[scope,hash,signature,placement.id]);
    await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('feature_placement.changed',$1,$2)",
      [property,{schemaVersion:1,placementId:placement.id,status:'ACTIVE'}]);
    return {id:placement.id};
  });
}
