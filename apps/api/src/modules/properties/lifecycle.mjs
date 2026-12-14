import {createHash} from 'node:crypto';
import {BadRequestException, ConflictException, HttpException, NotFoundException} from '@nestjs/common';
import {authorize, checkVersion, detail, propertyRow, revision, transaction} from './repository.mjs';
import {freeListingSlots} from '@makani/validation';
import {emitPublication} from './publication.mjs';
import {materiallyChanged, validatedSubmission} from './content.mjs';

/** @typedef {import('pg').PoolClient} Client */
/** @typedef {import('pg').QueryResultRow} Row */
/** @typedef {import('./repository.mjs').Actor} Actor */
const visibility = {
  SUBMIT: ['DRAFT','CHANGES_REQUESTED','PUBLISHED','EXPIRED'],
  EDIT: ['DRAFT','CHANGES_REQUESTED','PUBLISHED','EXPIRED','RENTED'],
  WITHDRAW: ['DRAFT','CHANGES_REQUESTED','REJECTED','PENDING_REVIEW','PUBLISHED','SOLD','RENTED','EXPIRED'],
  SOLD: ['PUBLISHED'], RENTED: ['PUBLISHED'], RELIST: ['RENTED'], RENEW: ['EXPIRED'],
  CANCEL_EDIT: ['DRAFT','PUBLISHED','EXPIRED','RENTED'],
};

/** @param {Client} db @param {Row} prev @param {Row} next @param {string} action @param {string | null} actor @param {string | null} [reason] */
async function transition(db, prev, next, action, actor, reason = null) {
  if (next.status === 'PUBLISHED' && (prev.status !== 'PUBLISHED' || !prev.unexpired)) {
    await enforcePublicationQuota(db,prev);
  }
  const {rows: [saved]} = await db.query(`
    UPDATE properties SET status=$2, editor_id=$3, live_revision_id=$4, expires_at=$5, version=version+1
    WHERE id=$1 RETURNING *, expires_at > statement_timestamp() AS unexpired
  `, [prev.id, next.status, next.editor_id, next.live_revision_id, next.expires_at]);
  await db.query(`
    INSERT INTO property_status_history (property_id,revision_id,version,from_status,to_status,action,actor_id,reason)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
  `, [prev.id, next.editor_id ?? next.live_revision_id ?? prev.editor_id, saved.version, prev.status, saved.status, action, actor, reason]);
  await emitPublication(db, prev, saved, action === 'REVOKE_MEDIA');
  return saved;
}

/** @param {Client} db @param {Row} property */
async function enforcePublicationQuota(db,property) {
  const args=[property.owner_id,property.id,freeListingSlots];
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('publication-quota:'||$1,0))",[property.owner_id]);
  const {rows:[quota]}=await db.query(`
    SELECT (SELECT count(*) FROM properties WHERE owner_id=$1 AND id<>$2
              AND status='PUBLISHED' AND expires_at>statement_timestamp()) <
           GREATEST($3::int, (SELECT COALESCE(sum(l.delta),0) FROM entitlement_ledger l
             JOIN user_plan_assignments a ON a.id=l.assignment_id
             WHERE l.user_id=$1 AND l.credit_type='LISTING_SLOT' AND a.status='ACTIVE'
               AND a.ends_at>statement_timestamp())) AS allowed
  `,args);
  if(!quota.allowed) throw new ConflictException({code:'LISTING_QUOTA_REACHED'});
}

/** @param {Client} db @param {Row} property @param {Row | null} source */
async function copyRevision(db, property, source) {
  const {rows: [next]} = await db.query('INSERT INTO property_revisions (property_id,content) VALUES ($1,$2) RETURNING id',
    [property.id, source?.content ?? {}]);
  if (source) await db.query(`
    INSERT INTO revision_media (revision_id,media_id,sort_order)
    SELECT $1,media_id,sort_order FROM revision_media WHERE revision_id=$2
  `, [next.id, source.id]);
  return next.id;
}

/** @param {Actor} actor @param {import('zod').infer<typeof import('@makani/validation').listingStart>} input @param {string | undefined} key */
export function createProperty(actor, input, key) {
  authorize(actor, 'create', 'Property');
  return transaction(async db => {
    const scope = 'properties.create:' + actor.id;
    const keyHash = key ? createHash('sha256').update(key).digest('hex') : null;
    const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    if (keyHash) {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [scope + ':' + keyHash]);
      const {rows: [saved]} = await db.query('SELECT * FROM idempotency_records WHERE scope=$1 AND key_hash=$2 FOR UPDATE', [scope,keyHash]);
      if (saved && saved.expires_at > new Date()) {
        if (saved.request_hash !== requestHash) throw new ConflictException({code: 'IDEMPOTENCY_KEY_REUSED'});
        return detail(db, await propertyRow(db, saved.resource_id, actor, 'owner', 'share'));
      }
      if (saved) await db.query('DELETE FROM idempotency_records WHERE id=$1', [saved.id]);
    }
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('property-create:'||$1,0))",[actor.id]);
    const {rows:[quota]}=await db.query(`SELECT count(*)::int AS used FROM properties
      WHERE owner_id=$1 AND created_at>=date_trunc('day',statement_timestamp(),'Africa/Cairo')`,[actor.id]);
    if(quota.used>=10) throw new HttpException({code:'PROPERTY_CREATE_LIMIT'},429);
    const {rows: [p]} = await db.query(`
      INSERT INTO properties (owner_id,category_id,purpose)
      SELECT $1,id,$3::listing_purpose FROM categories WHERE id=$2 AND is_active AND $3::listing_purpose=ANY(allowed_purposes) RETURNING *
    `, [actor.id, input.categoryId, input.purpose]);
    if (!p) throw new BadRequestException({code: 'INVALID_CATEGORY'});
    p.editor_id = await copyRevision(db,p,null);
    await db.query('UPDATE properties SET editor_id=$2 WHERE id=$1', [p.id,p.editor_id]);
    await db.query(`
      INSERT INTO property_status_history (property_id,revision_id,version,to_status,action,actor_id)
      VALUES ($1,$2,1,'DRAFT','CREATE',$3)
    `, [p.id,p.editor_id,actor.id]);
    if (keyHash) await db.query(`
      INSERT INTO idempotency_records (scope,key_hash,request_hash,resource_id,expires_at)
      VALUES ($1,$2,$3,$4,now()+interval '48 hours')
    `, [scope,keyHash,requestHash,p.id]);
    return detail(db,p);
  });
}

/** @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').editListing>} input */
export function updateDraft(actor,id,input) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'owner',true);
    checkVersion(p,input.version);
    const effective = p.status === 'PUBLISHED' && !p.unexpired ? 'EXPIRED' : p.status;
    if (!visibility.EDIT.includes(effective)) throw new ConflictException({code:'INVALID_PROPERTY_TRANSITION'});
    const r = await revision(db,p.editor_id);
    if (!r || r.id !== input.revisionId || r.state !== 'EDITING') throw new ConflictException({code:'REVISION_NOT_EDITABLE'});
    const {rowCount} = await db.query(`
      SELECT 1 FROM media_assets WHERE id=ANY($1::uuid[]) AND property_id=$2 AND status NOT IN ('FAILED','ABANDONED') AND revoked_at IS NULL
    `, [input.photos,id]);
    if (rowCount !== input.photos.length) throw new BadRequestException({code:'INVALID_PHOTOS'});
    await db.query('UPDATE property_revisions SET content=$2 WHERE id=$1',[r.id,input.content]);
    await db.query('DELETE FROM revision_media WHERE revision_id=$1',[r.id]);
    await db.query(`
      INSERT INTO revision_media (revision_id,media_id,sort_order)
      SELECT $1,id,position-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS m(id,position)
    `, [r.id,input.photos]);
    await db.query(`
      UPDATE media_assets m SET status='ABANDONED'
      WHERE m.uploaded_for=$1 AND m.id=ANY($2::uuid[])
        AND NOT EXISTS (SELECT 1 FROM revision_media rm WHERE rm.media_id=m.id)
    `,[r.id,r.photos]);
    return detail(db,await transition(db,p,p,'SAVE',actor.id));
  });
}

const nextExpiry = () => new Date(Date.now() + 30 * 86400000);

/** @param {Client} db @param {Row} p @param {Row} r */
async function submit(db,p,r) {
  const {data, location, hash} = await validatedSubmission(db,p,r);
  await db.query(`
    UPDATE property_revisions SET state='SUBMITTED', price_egp=$2, public_location=$3, content_hash=$4, rent_period=$5 WHERE id=$1
  `, [r.id,data.priceEgp,location,hash,data.rentPeriod]);
}

/** @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').ownerTransition>} input */
export function ownerAction(actor,id,input) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'owner',true);
    checkVersion(p,input.version);
    const action = input.action;
    const effective = p.status === 'PUBLISHED' && !p.unexpired ? 'EXPIRED' : p.status;
    if (!visibility[action].includes(effective)) throw new ConflictException({code:'INVALID_PROPERTY_TRANSITION'});
    const r = await revision(db,p.editor_id);
    const next = {...p};
    switch (action) {
      case 'EDIT': {
        if (r?.state === 'EDITING') return detail(db,p);
        if (r?.state === 'SUBMITTED') throw new ConflictException({code:'REVISION_IN_REVIEW'});
        if (r?.state === 'CHANGES_REQUESTED') await db.query("UPDATE property_revisions SET state='WITHDRAWN' WHERE id=$1",[r.id]);
        next.editor_id = await copyRevision(db,p,r ?? await revision(db,p.live_revision_id));
        break;
      }
      case 'SUBMIT':
        if (r?.state !== 'EDITING') throw new ConflictException({code:'REVISION_NOT_EDITABLE'});
        await submit(db,p,r);
        next.status = effective === 'PUBLISHED' ? 'PUBLISHED' : 'PENDING_REVIEW';
        break;
      case 'WITHDRAW':
      case 'CANCEL_EDIT':
        if (action === 'CANCEL_EDIT' && r?.state !== 'EDITING') throw new ConflictException({code:'REVISION_NOT_EDITABLE'});
        if (r && ['EDITING','SUBMITTED','CHANGES_REQUESTED'].includes(r.state)) {
          await db.query("UPDATE property_revisions SET state='WITHDRAWN' WHERE id=$1",[r.id]);
          await db.query('DELETE FROM moderation_locks WHERE revision_id=$1',[r.id]);
        }
        next.editor_id = null;
        if (action === 'WITHDRAW') next.status = 'ARCHIVED';
        break;
      case 'SOLD':
      case 'RENTED':
        if ((action === 'SOLD') !== (p.purpose === 'SALE')) throw new ConflictException({code:'INVALID_PURPOSE_TRANSITION'});
        if (r?.state === 'SUBMITTED') {
          await db.query("UPDATE property_revisions SET state='WITHDRAWN' WHERE id=$1",[r.id]);
          await db.query('DELETE FROM moderation_locks WHERE revision_id=$1',[r.id]);
          next.editor_id = null;
        }
        next.status = action;
        break;
      case 'RENEW': {
        const live = await revision(db,p.live_revision_id);
        if (!live) throw new ConflictException({code:'NO_APPROVED_REVISION'});
        if (r?.state === 'SUBMITTED') next.status = 'PENDING_REVIEW';
        else if (r?.state === 'EDITING') {
          if (JSON.stringify([live.content,live.photos]) === JSON.stringify([r.content,r.photos])) {
            await db.query("UPDATE property_revisions SET state='WITHDRAWN' WHERE id=$1",[r.id]);
            next.editor_id = null;
            next.status = 'PUBLISHED';
            next.expires_at = nextExpiry();
            break;
          }
          await submit(db,p,r);
          const needsReview = materiallyChanged(live,r);
          next.status = needsReview ? 'PENDING_REVIEW' : 'PUBLISHED';
          if (!needsReview) {
            // Renew the approved snapshot. The changes still have a review decision pending.
            next.expires_at = nextExpiry();
          }
        } else {
          next.status = 'PUBLISHED';
          next.expires_at = nextExpiry();
        }
        break;
      }
      case 'RELIST':
        next.status = 'PUBLISHED';
        next.expires_at = nextExpiry();
        break;
    }
    return detail(db,await transition(db,p,next,action,actor.id));
  });
}

/** @param {Client} db @param {Row} p @param {string} revisionId @param {number} version */
async function requireSubmission(db,p,revisionId,version) {
  checkVersion(p,version);
  const r = await revision(db,p.editor_id);
  if (!r || r.id !== revisionId || r.state !== 'SUBMITTED' ||
      !['PENDING_REVIEW','PUBLISHED','EXPIRED'].includes(p.status)) throw new ConflictException({code:'REVISION_NOT_SUBMITTED'});
  return r;
}

/** @param {Actor} actor @param {string} id @param {string} revisionId @param {number} version */
export function lockReview(actor,id,revisionId,version) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'review',true);
    await requireSubmission(db,p,revisionId,version);
    const {rows: [lock]} = await db.query(`
      INSERT INTO moderation_locks (revision_id,moderator_id,expires_at) VALUES ($1,$2,now()+interval '10 minutes')
      ON CONFLICT (revision_id) DO UPDATE SET moderator_id=EXCLUDED.moderator_id,expires_at=EXCLUDED.expires_at
      WHERE moderation_locks.expires_at <= now() OR moderation_locks.moderator_id=EXCLUDED.moderator_id
      RETURNING expires_at
    `,[revisionId,actor.id]);
    if (!lock) throw new ConflictException({code:'REVIEW_LOCKED'});
    return {expiresAt:lock.expires_at.toISOString()};
  });
}

/** @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').reviewDecision>} input */
export function decideReview(actor,id,input) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'review',true);
    const r = await requireSubmission(db,p,input.revisionId,input.version);
    const {rowCount} = await db.query('DELETE FROM moderation_locks WHERE revision_id=$1 AND moderator_id=$2 AND expires_at>now()',[r.id,actor.id]);
    if (!rowCount) throw new ConflictException({code:'REVIEW_LOCK_REQUIRED'});
    const {decision, reason = null} = input;
    const revisionState = {APPROVE:'APPROVED',REJECT:'REJECTED',REQUEST_CHANGES:'CHANGES_REQUESTED'}[decision];
    const next = {...p};
    if (decision === 'APPROVE') {
      const {rowCount: activeLister} = await db.query(
        "SELECT 1 FROM users WHERE id=$1 AND status='ACTIVE' AND deleted_at IS NULL AND role='LISTER' FOR SHARE",
        [p.owner_id],
      );
      if (!activeLister) throw new ConflictException({code:'OWNER_NOT_ELIGIBLE'});
      await validatedSubmission(db,p,r);
      if (p.live_revision_id) await db.query("UPDATE property_revisions SET state='SUPERSEDED' WHERE id=$1",[p.live_revision_id]);
      Object.assign(next,{status:'PUBLISHED',live_revision_id:r.id,editor_id:null,expires_at:nextExpiry()});
    } else if (!p.live_revision_id) next.status = revisionState;
    else if (p.status === 'PENDING_REVIEW' || (p.status === 'PUBLISHED' && !p.unexpired)) next.status = 'EXPIRED';
    await db.query('UPDATE property_revisions SET state=$2,reason=$3 WHERE id=$1',[r.id,revisionState,reason]);
    await db.query(`
      INSERT INTO moderation_decisions (property_id,revision_id,moderator_id,decision,reason,content_hash)
      VALUES ($1,$2,$3,$4,$5,$6)
    `,[id,r.id,actor.id,decision,reason,r.content_hash]);
    await db.query('INSERT INTO audit_logs (actor_id,event,resource_id) VALUES ($1,$2,$3)',[actor.id,'property.review.'+decision.toLowerCase(),r.id]);
    return detail(db,await transition(db,p,next,decision,actor.id,reason));
  });
}

/** @param {Client} db */
export async function expireListings(db) {
  const {rows} = await db.query(`
    SELECT * FROM properties WHERE status='PUBLISHED' AND expires_at<=statement_timestamp()
    ORDER BY expires_at,id LIMIT 50 FOR UPDATE SKIP LOCKED
  `);
  for (const p of rows) await transition(db,p,{...p,status:'EXPIRED'},'EXPIRE',null);
  return rows.length;
}

/** @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').reviewVisibility>} input */
export function moderateVisibility(actor,id,input) {
  return transaction(db => moderateVisibilityInTransaction(db,actor,id,input));
}

/** @param {Client} db @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').reviewVisibility>} input */
export async function moderateVisibilityInTransaction(db,actor,id,input) {
  const p = await propertyRow(db,id,actor,'review',true);
  checkVersion(p,input.version);
  const suspend = input.action === 'SUSPEND';
  if ((suspend && (p.status !== 'PUBLISHED' || !p.unexpired)) || (!suspend && p.status !== 'SUSPENDED')) {
    throw new ConflictException({code:'INVALID_PROPERTY_TRANSITION'});
  }
  const status = suspend ? 'SUSPENDED' : p.unexpired ? 'PUBLISHED' : 'EXPIRED';
  await db.query('INSERT INTO audit_logs (actor_id,event,resource_id) VALUES ($1,$2,$3)',[actor.id,'property.'+input.action.toLowerCase(),id]);
  return detail(db,await transition(db,p,{...p,status},input.action,actor.id,input.reason));
}

/** @param {Actor} actor @param {string} id @param {import('zod').infer<typeof import('@makani/validation').photoRevocation>} input */
export function revokePhoto(actor,id,input) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'review',true);
    checkVersion(p,input.version);
    const {rowCount} = await db.query(`
      UPDATE media_assets SET revoked_at=now(),revoked_reason=$3
      WHERE property_id=$1 AND id=$2 AND revoked_at IS NULL
    `,[id,input.mediaId,input.reason]);
    if (!rowCount) throw new NotFoundException();
    await db.query("INSERT INTO audit_logs (actor_id,event,resource_id) VALUES ($1,'property.media.revoked',$2)",[actor.id,input.mediaId]);
    return detail(db,await transition(db,p,p,'REVOKE_MEDIA',actor.id,input.reason));
  });
}

/** @param {Actor} actor @param {string} id */
export function readReview(actor,id) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'review','share');
    const r = await revision(db,p.editor_id);
    if (r?.state !== 'SUBMITTED') throw new NotFoundException();
    return detail(db,p);
  });
}

/** @param {Actor} actor @param {string} id */
export function publisherHistory(actor,id) {
  return transaction(async db => {
    const p = await propertyRow(db,id,actor,'review','share');
    const r = await revision(db,p.editor_id);
    if (r?.state !== 'SUBMITTED') throw new NotFoundException();
    const {rows}=await db.query(`SELECT listed.ref,d.decision,d.created_at FROM moderation_decisions d
      JOIN properties listed ON listed.id=d.property_id WHERE listed.owner_id=$1
      ORDER BY d.created_at DESC,d.id DESC LIMIT 12`,[p.owner_id]);
    return rows.map(row=>({ref:row.ref,decision:row.decision,occurredAt:row.created_at.toISOString()}));
  });
}
