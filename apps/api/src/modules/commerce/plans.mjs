import {lockActiveUser} from '../identity/index.mjs';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {ForbiddenError,subject} from '@casl/ability';
import {ConflictException,ForbiddenException,NotFoundException,ServiceUnavailableException} from '@nestjs/common';
import {adminPlanRequests,assignmentResponse,freeListingSlots,listingEntitlements,plan,planCatalog,planRequest,planRequestPage} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';

/** @typedef {import('pg').QueryResultRow} Row */
/** @typedef {import('pg').PoolClient} Client */
/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').planRequestInput>} RequestInput */
/** @typedef {import('zod').infer<typeof import('@makani/validation').assignmentInput>} AssignmentInput */

export const planColumns=`p.id,p.code,p.name_ar AS "nameAr",p.name_en AS "nameEn",p.display_price_egp AS "displayPriceEgp",
  p.duration_days AS "durationDays",p.listing_slots AS "listingSlots",p.feature_days AS "featureDays",
  p.refresh_credits AS "refreshCredits",p.includes_verified_badge AS "includesVerifiedBadge"`;
const requestColumns=`r.id,r.user_id AS "userId",r.plan_id AS "planId",r.property_id AS "propertyId", r.status,
  r.created_at AS "createdAt",p.code AS "planCode",p.name_ar AS "nameAr",p.name_en AS "nameEn"`;
const keyHash=(/** @type {string} */ value)=>createHash('sha256').update(value).digest('hex');

/** @param {Actor|null} actor @param {string} action @param {string} resource @param {string} [userId] */
function authorize(actor,action,resource,userId) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan(action,userId?subject(resource,{userId}):resource);
}

/** @param {unknown} value @param {string} [secretOverride] */
export function privateInputHash(value, secretOverride) {
  const secret = secretOverride ?? process.env.AUTH_SIGNING_KEY;
  if (!secret) throw new ServiceUnavailableException();
  return createHmac('sha256', secret).update(JSON.stringify(value)).digest('hex');
}

/**
 * Constant-time check supporting AUTH_SIGNING_KEY_PREVIOUS during zero-downtime key rotation (F-41).
 * @param {string | null | undefined} stored @param {unknown} value
 */
export function matchesPrivateInputHash(stored, value) {
  if (!stored) return false;
  const storedBuf = Buffer.from(stored, 'utf8');
  for (const secret of [process.env.AUTH_SIGNING_KEY, process.env.AUTH_SIGNING_KEY_PREVIOUS]) {
    if (!secret) continue;
    const candidate = Buffer.from(privateInputHash(value, secret), 'utf8');
    if (candidate.length === storedBuf.length && timingSafeEqual(candidate, storedBuf)) return true;
  }
  return false;
}

/** @param {Row} row */
const presentRequest=row=>({...row,createdAt:row.createdAt.toISOString()});
/** @param {Row} row */
export const presentAssignment=row=>assignmentResponse.parse({id:row.id,status:row.status,planSnapshot:row.plan_snapshot,endsAt:row.ends_at.toISOString()});

/** @returns {Promise<import('zod').infer<typeof planCatalog>>} */
export async function listPlans() {
  authorize(null,'read','Plan');
  const {rows}=await propertyPool.query(`SELECT ${planColumns} FROM plans p WHERE p.is_active ORDER BY p.duration_days,p.code`);
  return planCatalog.parse(rows);
}

/** @param {Actor} actor @param {RequestInput} input @param {string} key */
export function submitPlanRequest(actor,input,key) {
  if (actor.role!=='LISTER') throw new ForbiddenException();
  authorize(actor,'create','PlanRequest',actor.id);
  return transaction(async db=>{
    await lockActiveUser(db,actor.id);
    const hash=keyHash(key), fingerprint=privateInputHash(input);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['plan-request:'+actor.id+':'+hash]);
    const {rows:[prior]}=await db.query(`SELECT ${requestColumns},r.request_hash FROM plan_requests r
      JOIN plans p ON p.id=r.plan_id WHERE r.user_id=$1 AND r.key_hash=$2`,[actor.id,hash]);
    if (prior) {
      if (!matchesPrivateInputHash(prior.request_hash, input)) throw new ConflictException({code:'IDEMPOTENCY_KEY_REUSED'});
      return planRequest.parse(presentRequest(prior));
    }
    const {rows:[selected]}=await db.query('SELECT code FROM plans WHERE id=$1 AND is_active',[input.planId]);
    if (!selected) throw new NotFoundException();
    if (selected.code.startsWith('FEATURE_') !== Boolean(input.propertyId)) throw new ConflictException({code:'PLAN_PROPERTY_REQUIRED'});
    if (input.propertyId) {
      const owned=await db.query("SELECT 1 FROM properties WHERE id=$1 AND owner_id=$2 AND status='PUBLISHED' AND expires_at>now()",
        [input.propertyId,actor.id]);
      if (!owned.rowCount) throw new NotFoundException();
    }
    const {rows:[created]}=await db.query(`WITH r AS (
        INSERT INTO plan_requests(user_id,plan_id,property_id,phone,agency,note,key_hash,request_hash)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *
      ) SELECT ${requestColumns} FROM r JOIN plans p ON p.id=r.plan_id`,
    [actor.id,input.planId,input.propertyId??null,input.phone,input.agency??null,input.note??null,hash,fingerprint]);
    return planRequest.parse(presentRequest(created));
  });
}

/** @param {Actor} actor @param {string|undefined} cursor @param {boolean} admin */
export async function listPlanRequests(actor,cursor,admin) {
  authorize(actor,admin?'manage':'read','PlanRequest',admin?undefined:actor.id);
  const {rows}=await propertyPool.query(`SELECT ${requestColumns}${admin?',r.phone,r.agency,r.note':''}
    FROM plan_requests r JOIN plans p ON p.id=r.plan_id
    WHERE (${admin?"r.status='NEW' AND r.phone<>''":"r.user_id=$1"}) AND ($2::uuid IS NULL OR r.id<$2)
      AND $1::uuid IS NOT NULL ORDER BY r.id DESC LIMIT 21`,[actor.id,cursor??null]);
  const items=rows.slice(0,20).map(presentRequest);
  return (admin?adminPlanRequests:planRequestPage).parse({items,next:rows.length>20?rows[19]?.id:null});
}

/** @param {Actor} actor @param {string} id @param {string} reason */
export function declinePlanRequest(actor,id,reason) {
  authorize(actor,'manage','PlanRequest');
  return transaction(async db=>{
    const {rows:[prior]}=await db.query(`SELECT ${requestColumns},r.handled_by FROM plan_requests r
      JOIN plans p ON p.id=r.plan_id WHERE r.id=$1 FOR UPDATE OF r`,[id]);
    if(!prior) throw new NotFoundException();
    if(prior.status==='DECLINED'&&prior.handled_by===actor.id) return planRequest.parse(presentRequest(prior));
    if(prior.status!=='NEW') throw new ConflictException({code:'PLAN_REQUEST_ALREADY_HANDLED'});
    await db.query("UPDATE plan_requests SET status='DECLINED',handled_by=$1,handled_at=now() WHERE id=$2",[actor.id,id]);
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id,changes) VALUES ($1,'plan.request_declined',$2,$3)",
      [actor.id,id,{before:{status:'NEW'},after:{status:'DECLINED',reason}}]);
    return planRequest.parse(presentRequest({...prior,status:'DECLINED'}));
  });
}

/** @param {Actor} actor */
export async function entitlements(actor) {
  authorize(actor,'read','PlanRequest',actor.id);
  return transaction(async db=>{
    const credits=await db.query(`SELECT l.credit_type,COALESCE(sum(l.delta) FILTER (
        WHERE a.status='ACTIVE' AND a.ends_at>statement_timestamp()),0)::int AS balance
      FROM entitlement_ledger l JOIN user_plan_assignments a ON a.id=l.assignment_id
      WHERE l.user_id=$1 GROUP BY l.credit_type`,[actor.id]);
    const assignments=await db.query(`SELECT id,plan_snapshot,ends_at FROM user_plan_assignments
      WHERE user_id=$1 AND status='ACTIVE' AND ends_at>now() ORDER BY ends_at,id`,[actor.id]);
    const listingCount=await db.query("SELECT count(*)::int AS count FROM properties WHERE owner_id=$1 AND status='PUBLISHED' AND expires_at>now()",[actor.id]);
    return listingEntitlements.parse({balances:Object.fromEntries(credits.rows.map(row=>[row.credit_type,row.balance])),
      freeListingSlots,activeListings:listingCount.rows[0].count,
      assignments:assignments.rows.map(row=>({id:row.id,planSnapshot:row.plan_snapshot,endsAt:row.ends_at.toISOString()}))});
  });
}

/** @param {Client} db @param {Row} assignment @param {string} type @param {number} delta @param {string} entryType @param {string|null} actor @param {string} [activity] */
export async function credit(db,assignment,type,delta,entryType,actor,activity) {
  const {rows:[entry]}=await db.query(`INSERT INTO entitlement_ledger
    (user_id,credit_type,entry_type,delta,assignment_id,activity_key,actor_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
  [assignment.user_id,type,entryType,delta,assignment.id,activity??`${assignment.id}:${entryType}:${type}`,actor]);
  await db.query(`INSERT INTO user_entitlements (user_id,credit_type,balance) VALUES ($1,$2,GREATEST($3,0))
    ON CONFLICT(user_id,credit_type) DO UPDATE SET balance=user_entitlements.balance+$3,updated_at=now()`,[assignment.user_id,type,delta]);
  return entry.id;
}

/** @param {Actor} actor @param {string} userId @param {AssignmentInput} input @param {string} key */
export function activatePlan(actor,userId,input,key) {
  authorize(actor,'manage','PlanRequest');
  return transaction(async db=>{
    const {rows:[account]}=await db.query("SELECT id FROM users WHERE id=$1 AND role='LISTER' AND status='ACTIVE' FOR UPDATE",[userId]);
    if (!account) throw new NotFoundException();
    const {rows:[request]}=await db.query(`SELECT r.*,p.is_active FROM plan_requests r JOIN plans p ON p.id=r.plan_id
      WHERE r.id=$1 AND r.user_id=$2 FOR UPDATE OF r,p`,[input.requestId,userId]);
    if (!request) throw new NotFoundException();
    const activationPayload = input.recordedRevenueEgp ? [key,input.externalRef??null,input.recordedRevenueEgp] : [key,input.externalRef??null];
    const consumingKey=privateInputHash(activationPayload);
    if (request.status==='ACTIVATED') {
      const {rows:[prior]}=await db.query('SELECT * FROM user_plan_assignments WHERE request_id=$1',[request.id]);
      if (!matchesPrivateInputHash(prior?.activation_key, activationPayload)) throw new ConflictException({code:'PLAN_ALREADY_ACTIVATED'});
      return presentAssignment(prior);
    }
    if (request.status!=='NEW' || !request.is_active) throw new ConflictException({code:'PLAN_UNAVAILABLE'});
    const snapshot=plan.parse((await db.query(`SELECT ${planColumns} FROM plans p WHERE id=$1`,[request.plan_id])).rows[0]);
    if (request.property_id) {
      const owned=await db.query(`SELECT 1 FROM properties WHERE id=$1 AND owner_id=$2 AND status='PUBLISHED'
        AND expires_at>now() FOR UPDATE`,[request.property_id,userId]);
      if (!owned.rowCount) throw new NotFoundException();
      if (snapshot.featureDays > 0) {
        const activePlacement = await db.query(
          "SELECT 1 FROM feature_placements WHERE property_id=$1 AND status='ACTIVE' AND ends_at>now()",
          [request.property_id],
        );
        if (activePlacement.rowCount) throw new ConflictException({code:'FEATURE_ALREADY_ACTIVE'});
      }
    }
    const {rows:[assignment]}=await db.query(`INSERT INTO user_plan_assignments
      (user_id,plan_id,request_id,plan_snapshot,ends_at,created_by,external_ref,activation_key,recorded_revenue_egp)
      VALUES ($1,$2,$3,$4,now()+make_interval(days=>$5),$6,$7,$8,$9) RETURNING *`,
    [userId,snapshot.id,request.id,snapshot,snapshot.durationDays,actor.id,input.externalRef??null,consumingKey,input.recordedRevenueEgp??null]);
    for (const [type,amount] of /** @type {Array<[string,number]>} */ ([
      ['LISTING_SLOT',snapshot.listingSlots],['FEATURE_DAYS',snapshot.featureDays],['REFRESH',snapshot.refreshCredits],
    ])) {
      if (amount===0) continue;
      const grant=await credit(db,assignment,type,amount,'GRANT',actor.id);
      if (type==='FEATURE_DAYS' && request.property_id) {
        const consume=await credit(db,assignment,type,-amount,'CONSUME',actor.id);
        const {rows:[placement]}=await db.query(`INSERT INTO feature_placements (property_id,assignment_id,grant_entry_id,ends_at)
          VALUES ($1,$2,$3,$4) RETURNING id`,[request.property_id,assignment.id,grant,assignment.ends_at]);
        await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('feature_placement.changed',$1,$2)",
          [request.property_id,{schemaVersion:1,placementId:placement.id,entryId:consume,status:'ACTIVE'}]);
      }
    }
    if(snapshot.includesVerifiedBadge) await queueBadgeRefresh(db,userId);
    await db.query("UPDATE plan_requests SET status='ACTIVATED',handled_by=$2,handled_at=now() WHERE id=$1",[request.id,actor.id]);
    await db.query("INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,'plan.activated',$2)",[actor.id,assignment.id]);
    return presentAssignment(assignment);
  });
}

export function expirePlans() {
  return transaction(async db=>{
    const {rows:[row]}=await db.query(`SELECT a.* FROM user_plan_assignments a JOIN users u ON u.id=a.user_id
      WHERE a.status='ACTIVE' AND a.ends_at<=now() ORDER BY a.ends_at,a.id LIMIT 1 FOR UPDATE OF u,a SKIP LOCKED`);
    if (!row) {
      const {rows:[placement]}=await db.query(`WITH due AS (
        SELECT id FROM feature_placements WHERE status='ACTIVE' AND ends_at<=now()
        ORDER BY ends_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE feature_placements SET status='ENDED' FROM due WHERE feature_placements.id=due.id
      RETURNING feature_placements.id,property_id`);
      if(!placement) return false;
      await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('feature_placement.changed',$1,$2)",
        [placement.property_id,{schemaVersion:1,placementId:placement.id,status:'ENDED'}]);
      return true;
    }
    await expireAssignment(db,row,'EXPIRED',null);
    return true;
  });
}

/** @param {Client} db @param {Row} row @param {'EXPIRED'|'REVOKED'} status @param {string|null} actor */
export async function expireAssignment(db,row,status,actor) {
  await db.query('UPDATE user_plan_assignments SET status=$2 WHERE id=$1',[row.id,status]);
  const {rows:remaining}=await db.query(`SELECT credit_type,sum(delta)::int AS amount FROM entitlement_ledger
    WHERE assignment_id=$1 GROUP BY credit_type HAVING sum(delta)>0`,[row.id]);
  for(const item of remaining) await credit(db,row,item.credit_type,-item.amount,status==='REVOKED'?'REVOKE':'EXPIRE',actor);
  const {rows:placements}=await db.query("UPDATE feature_placements SET status=$2 WHERE assignment_id=$1 AND status='ACTIVE' RETURNING id,property_id",
    [row.id,status==='REVOKED'?'REVOKED':'ENDED']);
  for(const placement of placements) {
    await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('feature_placement.changed',$1,$2)",
      [placement.property_id,{schemaVersion:1,placementId:placement.id,status:status==='REVOKED'?'REVOKED':'ENDED'}]);
  }
  if(row.plan_snapshot.includesVerifiedBadge) await queueBadgeRefresh(db,row.user_id);
  if(status==='EXPIRED') await db.query("INSERT INTO audit_logs(event,resource_id) VALUES ('plan.expired',$1)",[row.id]);
}
/** @param {Client} db @param {string} user */
async function queueBadgeRefresh(db,user) {
  await db.query(`INSERT INTO outbox_events(event,aggregate_id,payload)
    SELECT 'property.owner_changed',id,jsonb_build_object('schemaVersion',1,'version',version)
    FROM properties WHERE owner_id=$1 AND status='PUBLISHED'`,[user]);
}