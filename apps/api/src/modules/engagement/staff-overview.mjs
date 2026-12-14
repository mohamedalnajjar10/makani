import {ForbiddenError} from '@casl/ability';
import {BadRequestException} from '@nestjs/common';
import {adminMetrics,auditPage,moderationCursor,moderationQueue} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool} from '../../database.mjs';

/** @typedef {{id:string,role:string}} Actor */
/** @typedef {import('zod').infer<typeof import('@makani/validation').auditFilters>} Filters */

/** @param {Actor} actor @param {string|undefined} cursor */
export async function pendingModeration(actor,cursor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('review','Property');
  let position=null;
  if(cursor) {
    try { position=moderationCursor.parse(JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'))); }
    catch { throw new BadRequestException(); }
  }
  const {rows}=await propertyPool.query(`
    WITH queue AS (
      SELECT p.id,p.ref,r.id AS "revisionId",p.version,r.content->>'title' AS title,u.full_name AS publisher,
        flags.fresh AS "isNew", flags.duplicate, flags.reports, COALESCE(history.submitted,r.created_at) AS "submittedAt",
        (CASE WHEN flags.reports>0 THEN 4 ELSE 0 END)+(CASE WHEN flags.duplicate THEN 2 ELSE 0 END)
         +(CASE WHEN flags.fresh THEN 1 ELSE 0 END) AS priority
      FROM properties p JOIN property_revisions r ON r.id=p.editor_id AND r.state='SUBMITTED'
      JOIN users u ON u.id=p.owner_id
      CROSS JOIN LATERAL (
        SELECT NOT EXISTS (SELECT 1 FROM properties owned WHERE owned.owner_id=u.id AND owned.live_revision_id IS NOT NULL) AS fresh,
          EXISTS(SELECT 1 FROM revision_media l JOIN media_assets m ON m.id=l.media_id WHERE l.revision_id=r.id AND m.duplicate) AS duplicate,
          (SELECT count(*)::int FROM reports f WHERE f.property_id=p.id AND f.status='OPEN') AS reports
      ) flags
      LEFT JOIN LATERAL (
        SELECT created_at AS submitted FROM property_status_history
        WHERE property_id=p.id AND revision_id=r.id AND action IN ('SUBMIT','RENEW')
        ORDER BY version DESC LIMIT 1
      ) history ON true
      WHERE p.status <> 'ARCHIVED' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
    )
    SELECT * FROM queue WHERE $1::int IS NULL OR priority<$1 OR
      (priority=$1 AND ("submittedAt",id)>($2::timestamptz,$3::uuid))
    ORDER BY priority DESC,"submittedAt",id LIMIT 21
  `,[position?.priority??null,position?.submittedAt??null,position?.id??null]);
  const items=rows.slice(0,20).map(row=>({...row,submittedAt:row.submittedAt.toISOString()}));
  const last=items[19];
  const next=rows.length>20?Buffer.from(JSON.stringify({id:rows[19].id,priority:rows[19].priority,submittedAt:last.submittedAt})).toString('base64url'):null;
  return moderationQueue.parse({items,next});
}

/** @param {Actor} actor */
export async function overviewMetrics(actor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('read','AdminMetrics');
  const {rows:[row]}=await propertyPool.query(`
    WITH day AS (SELECT date_trunc('day',statement_timestamp(),'Africa/Cairo') AS start),
      review AS (
        SELECT d.decision,extract(epoch FROM (d.created_at-COALESCE((
          SELECT h.created_at FROM property_status_history h WHERE h.property_id=d.property_id AND h.revision_id=d.revision_id
          AND h.action IN ('SUBMIT','RENEW') ORDER BY h.version DESC LIMIT 1
        ),r.created_at))) AS seconds
        FROM moderation_decisions d JOIN property_revisions r ON r.id=d.revision_id
        WHERE d.created_at>=(SELECT start FROM day)
      ),
      distribution AS (
        SELECT (r.public_location->'areaIds'->>0)::int AS governorate,p.category_id AS category,count(*)::int AS count
        FROM properties p JOIN property_revisions r ON r.id=p.live_revision_id JOIN users u ON u.id=p.owner_id
        WHERE p.status='PUBLISHED' AND p.expires_at>now() AND u.status='ACTIVE' AND u.deleted_at IS NULL
          AND r.state='APPROVED' AND (r.public_location->'areaIds'->>0) IS NOT NULL GROUP BY 1,2
      )
    SELECT (SELECT count(*)::int FROM properties WHERE created_at>=(SELECT start FROM day)) AS "newListings",
      (SELECT count(*)::int FROM review WHERE decision='APPROVE') AS approved,
      (SELECT count(*)::int FROM review WHERE decision='REJECT') AS rejected,
      (SELECT count(*)::int FROM users WHERE created_at>=(SELECT start FROM day)) AS "newUsers",
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) FROM review) AS "medianReviewSeconds",
      (SELECT count(*)::int FROM lead_events WHERE created_at>=(SELECT start FROM day)) AS leads,
      (SELECT COALESCE(sum(recorded_revenue_egp),0)::text FROM user_plan_assignments
        WHERE starts_at >= (SELECT start FROM day)) AS "recordedRevenueEgp", (SELECT COALESCE(jsonb_agg(distribution),'[]') FROM distribution) AS distributions
  `);
  return adminMetrics.parse(row);
}

/** @param {Actor} actor @param {Filters} filters */
export async function listAudit(actor,filters) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('read','AuditLog');
  const {rows}=await propertyPool.query(`
    SELECT id,actor_id AS "actorId",resource_id AS "resourceId",event,created_at AS "createdAt",changes FROM audit_logs
    WHERE ($1::uuid IS NULL OR id<$1) AND ($2::uuid IS NULL OR actor_id=$2) AND ($3::uuid IS NULL OR resource_id=$3)
      AND ($4::date IS NULL OR created_at>=($4::date::timestamp AT TIME ZONE 'Africa/Cairo'))
      AND ($5::date IS NULL OR created_at<(($5::date+1)::timestamp AT TIME ZONE 'Africa/Cairo'))
    ORDER BY id DESC LIMIT 21`,[filters.cursor??null,filters.actorId??null,filters.resourceId??null,filters.from??null,filters.to??null]);
  return auditPage.parse({items:rows.slice(0,20).map(row=>({...row,createdAt:row.createdAt.toISOString()})),next:rows.length>20?rows[19].id:null});
}
