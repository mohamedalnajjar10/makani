import {createHash} from 'node:crypto';
import {BadRequestException, ConflictException, NotFoundException} from '@nestjs/common';
import {authorize, propertyPool, propertyRow, revision, transaction} from './repository.mjs';
import {headUpload, signPreview, signUpload} from './storage.mjs';

/** @typedef {import('./repository.mjs').Actor} Actor */

/** @param {Actor} actor @param {string} propertyId @param {import('zod').infer<typeof import('@makani/validation').photoIntent>} input */
export function createIntent(actor,propertyId,input) {
  return transaction(async db => {
    const p = await propertyRow(db,propertyId,actor,'owner',true);
    const r = await revision(db,p.editor_id);
    if (!r || r.id !== input.revisionId || r.state !== 'EDITING') throw new ConflictException({code:'REVISION_NOT_EDITABLE'});
    const {rows: [count]} = await db.query(`
      SELECT count(*)::int AS total FROM media_assets WHERE uploaded_for=$1 AND status IN ('INTENT','UPLOADED','READY')
      AND revoked_at IS NULL
    `, [r.id]);
    if (count.total >= 20) throw new BadRequestException({code:'PHOTO_LIMIT'});
    const {rows: [media]} = await db.query(`
      INSERT INTO media_assets (owner_id,property_id,uploaded_for,bytes,mime,sha256)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id
    `,[actor.id,p.id,r.id,input.bytes,input.mime,input.sha256]);
    const url = await signUpload(media.id,input.bytes,input.mime);
    return {mediaId:media.id,presignedPutUrl:url,requiredHeaders:{'Content-Type':input.mime},expiresIn:300};
  });
}

/** @param {Actor} actor @param {string} propertyId @param {string} id */
export function completeUpload(actor,propertyId,id) {
  return transaction(async db => {
    const p = await propertyRow(db,propertyId,actor,'owner',true);
    const {rows: [media]} = await db.query('SELECT * FROM media_assets WHERE id=$1 AND property_id=$2 AND owner_id=$3 FOR UPDATE',[id,p.id,actor.id]);
    if (!media || media.revoked_at) throw new NotFoundException();
    if (media.status === 'UPLOADED' || media.status === 'READY') return {status:media.status};
    const editor = await revision(db,p.editor_id);
    if (media.status !== 'INTENT' || media.uploaded_for !== editor?.id || editor.state !== 'EDITING') {
      throw new ConflictException({code:'UPLOAD_NOT_ACTIVE'});
    }
    if (Date.now() - media.created_at.getTime() > 300000) throw new ConflictException({code:'UPLOAD_EXPIRED'});
    const head = await headUpload(id).catch(error => {
      if (error.$metadata?.httpStatusCode === 404) throw new BadRequestException({code:'UPLOAD_MISSING'});
      throw error;
    });
    if (head.ContentLength !== media.bytes || head.ContentType !== media.mime) throw new BadRequestException({code:'UPLOAD_MISMATCH'});
    await db.query("UPDATE media_assets SET status='UPLOADED' WHERE id=$1",[id]);
    await db.query("INSERT INTO outbox_events (event,aggregate_id,payload) VALUES ('property.media.uploaded',$1,'{}')",[id]);
    return {status:'UPLOADED'};
  });
}

/** @param {Actor} actor @param {string} id */
export async function preview(actor,id) {
  const {rows: [media]} = await propertyPool.query(`
    SELECT m.owner_id, r.state, p.editor_id, r.id AS submitted_id
    FROM media_assets m JOIN properties p ON p.id=m.property_id
    LEFT JOIN revision_media rm ON rm.media_id=m.id AND rm.revision_id=p.editor_id
    LEFT JOIN property_revisions r ON r.id=rm.revision_id AND r.state='SUBMITTED'
    WHERE m.id=$1 AND m.status='READY' AND m.revoked_at IS NULL
  `,[id]);
  if (!media) throw new NotFoundException();
  if (actor.id === media.owner_id) authorize(actor,'update','Property');
  else {
    if (!media.submitted_id || !['ADMIN','MODERATOR'].includes(actor.role)) throw new NotFoundException();
    authorize(actor,'review','Property');
  }
  return {url:await signPreview(id)};
}

/** @param {Buffer} bytes @param {string} sha */
export function matchesUpload(bytes,sha) {
  return createHash('sha256').update(bytes).digest('hex') === sha;
}
