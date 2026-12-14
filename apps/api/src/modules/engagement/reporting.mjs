import {ForbiddenError,subject} from '@casl/ability';
import {ConflictException,NotFoundException} from '@nestjs/common';
import {leadStats,reportGroups,reportReceipt} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';
import {moderateVisibilityInTransaction, publicPropertyEligibility} from '../properties/index.mjs';

/** @typedef {{id:string, role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').reportInput>} ReportInput */
/** @typedef {import('zod').infer<typeof import('@makani/validation').reportDecision>} Decision */
/** @typedef {import('zod').infer<typeof import('@makani/validation').leadInput>} LeadInput */

const eligible=`FROM properties p JOIN users u ON u.id=p.owner_id
  JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id WHERE p.id=$1 AND ${publicPropertyEligibility}`;

/** @param {Actor} actor @param {string} id @param {ReportInput} input */
export async function createReport(actor,id,input) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('create','Report');
  const {rows:[row]}=await propertyPool.query(`
    INSERT INTO reports(property_id,reporter_id,media_id,reason,details)
    SELECT p.id,$2,$3,$4,$5 ${eligible}
      AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM media_assets m JOIN revision_media link ON link.media_id=m.id
         WHERE m.id=$3 AND m.property_id=p.id AND m.revoked_at IS NULL AND m.status='READY' AND link.revision_id=r.id))
    ON CONFLICT(property_id,reporter_id,media_id) DO UPDATE SET reason=reports.reason RETURNING id,status
  `,[id,actor.id,input.mediaId??null,input.reason,input.details??null]);
  if(!row) throw new NotFoundException();
  return reportReceipt.parse(row);
}

/** @param {Actor} actor @param {string|undefined} cursor */
export async function pendingReports(actor,cursor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('triage','Report');
  const {rows}=await propertyPool.query(`
    WITH page AS (
      SELECT property_id,count(*)::int AS count FROM reports
      WHERE status='OPEN' AND ($1::uuid IS NULL OR property_id<$1) GROUP BY property_id ORDER BY property_id DESC LIMIT 21
    )
    SELECT page.property_id AS "propertyId",p.ref,page.count, r.reports FROM page
    JOIN properties p ON p.id=page.property_id
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',id,'reason',reason,'details',details,'mediaId',media_id) ORDER BY id) AS reports
      FROM (SELECT id,reason,details,media_id FROM reports WHERE property_id=p.id AND status='OPEN' ORDER BY id LIMIT 10) first
    ) r ORDER BY page.property_id DESC
  `,[cursor??null]);
  return reportGroups.parse({items:rows.slice(0,20),next:rows.length>20?rows[19]?.propertyId:null});
}

/** @param {Actor} actor @param {string} id @param {Decision} input */
export function resolveReport(actor,id,input) {
  const abilities=ForbiddenError.from(defineAbilityFor(actor));
  abilities.throwUnlessCan(input.action==='BAN'?'ban':'triage','Report');
  return transaction(async db=>{
    const {rows:[row]}=await db.query(`SELECT report.*,p.owner_id,p.status AS property_status,p.version,
      p.expires_at > statement_timestamp() AS unexpired
      FROM reports report JOIN properties p ON p.id=report.property_id WHERE report.id=$1 FOR UPDATE OF report, p`,[id]);
    if(!row) throw new NotFoundException();
    if(row.status!=='OPEN') return reportReceipt.parse(row);
    if (input.action==='HIDE' && row.property_status==='PUBLISHED' && row.unexpired) {
      await moderateVisibilityInTransaction(db,actor,row.property_id,{action:'SUSPEND',version:row.version,reason:input.note});
    }
    if(input.action==='BAN') {
      const banned=await db.query(
        "UPDATE users SET status='BANNED',token_version=token_version+1 WHERE id=$1 AND role IN ('LISTER','SEEKER') AND deleted_at IS NULL AND status<>'DELETED' RETURNING id",
        [row.owner_id],
      );
      if(!banned.rowCount) throw new ConflictException({code:'REPORT_OWNER_PROTECTED'});
      await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[row.owner_id]);
      await db.query(`INSERT INTO outbox_events(event,aggregate_id,payload)
        SELECT 'property.owner_banned',id,jsonb_build_object('schemaVersion',1,'version',version)
        FROM properties WHERE owner_id=$1 AND status='PUBLISHED'`,[row.owner_id]);
      await db.query('UPDATE property_publication SET projection=NULL WHERE property_id IN (SELECT id FROM properties WHERE owner_id=$1)',[row.owner_id]);
    }
    if(input.action==='WARN') {
      await db.query("INSERT INTO outbox_events(event,aggregate_id,payload) VALUES ('report.publisher_warned',$1,$2)",
        [row.property_id,{schemaVersion:1,reportId:id,recipientId:row.owner_id}]);
    }
    await db.query("UPDATE reports SET status='RESOLVED',handled_by=$2,resolution=$3 WHERE id=$1",[id,actor.id,input.note]);
    await db.query('INSERT INTO audit_logs(actor_id,event,resource_id) VALUES ($1,$2,$3)',[actor.id,'report.'+input.action.toLowerCase(),id]);
    return reportReceipt.parse({id,status:'RESOLVED'});
  });
}

/** @param {Actor} actor @param {string} id @param {LeadInput} input */
export async function addLeadAction(actor,id,input) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('create','LeadEvent');
  const result=await propertyPool.query(`
    WITH target AS (SELECT p.id,p.owner_id ${eligible} AND p.owner_id<>$2
      AND ($4='SHARE' OR EXISTS (SELECT 1 FROM contact_reveals WHERE viewer_id=$2 AND property_id=$1))),
    inserted AS (
       INSERT INTO lead_events(property_id,owner_id,actor_id,action_id,type)
       SELECT id,owner_id,$2,$3,$4 FROM target
       ON CONFLICT(action_id) DO NOTHING
    ) SELECT id FROM target
  `,[id,actor.id,input.actionId,input.type]);
  if(!result.rowCount) throw new NotFoundException();
  return {accepted:true};
}

/** @param {Actor} actor @param {string|undefined} cursor @param {string} [only] */
export async function listLeadStats(actor,cursor,only) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('read',subject('LeadEvent',{ownerId:actor.id}));
  const {rows}=await propertyPool.query(`
    WITH page AS (SELECT id,ref FROM properties WHERE owner_id=$1 AND ($2::uuid IS NULL OR id<$2)
      AND ($3::uuid IS NULL OR id=$3) ORDER BY id DESC LIMIT 21)
    SELECT p.id AS "propertyId",p.ref,count(e.id) FILTER (WHERE e.type='VIEW_PHONE')::int AS "phoneReveals",
      count(e.id) FILTER (WHERE e.type='CALL_CLICK')::int AS "callClicks",
      count(e.id) FILTER (WHERE e.type='WHATSAPP_CLICK')::int AS "whatsAppClicks",
      count(e.id) FILTER (WHERE e.type='VIEWING_REQUEST')::int AS viewings,
      count(e.id) FILTER (WHERE e.type='SHARE')::int AS shares
    FROM page p LEFT JOIN lead_events e ON e.property_id=p.id AND e.owner_id=$1 GROUP BY p.id,p.ref ORDER BY p.id DESC
  `,[actor.id,cursor??null,only??null]);
  if(only&&!rows.length) throw new NotFoundException();
  return leadStats.parse({items:rows.slice(0,20),next:rows.length>20?rows[19]?.propertyId:null});
}
