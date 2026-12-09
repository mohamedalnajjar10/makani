import {transaction} from './repository.mjs';
import {applyPublication} from './publication.mjs';
import {expireListings} from './lifecycle.mjs';
import {matchesUpload} from './media.mjs';
import {processPhoto} from './image.mjs';
import {deleteUpload, deleteVariants, fetchUpload, writeVariant} from './storage.mjs';

/** @param {import('pg').PoolClient} db @param {string} id */
async function processMedia(db,id) {
  const {rows: [media]} = await db.query('SELECT * FROM media_assets WHERE id=$1 FOR UPDATE',[id]);
  if (media?.status !== 'UPLOADED' || media.revoked_at) return;
  const object = await fetchUpload(id).catch(error => {
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  });
  const bytes = object && object.ContentLength === media.bytes ? await object.Body?.transformToByteArray() : null;
  const input = bytes && Buffer.from(bytes);
  const photo = input && matchesUpload(input,media.sha256) ? await processPhoto(input,media.mime).catch(() => null) : null;
  if (!photo) {
    await db.query("UPDATE media_assets SET status='FAILED' WHERE id=$1",[id]);
    return;
  }
  await Promise.all(photo.variants.map(variant => writeVariant(id,/** @type {'thumb'|'md'|'lg'} */ (variant.size),variant.bytes)));
  await db.query(`
    UPDATE media_assets m SET status='READY',blurhash=$2,phash=$3,
      duplicate=EXISTS (SELECT 1 FROM media_assets other WHERE other.owner_id=m.owner_id
        AND other.id<>m.id AND other.status='READY' AND other.phash IS NOT NULL
        AND bit_count(('x'||other.phash)::bit(64) # ('x'||$3)::bit(64)) <= 6)
    WHERE m.id=$1
  `,[id,photo.blurhash,photo.phash]);
}

export function relayPropertyEvent() {
  return transaction(async db => {
    const {rows: [event]} = await db.query(`
      SELECT * FROM outbox_events WHERE processed_at IS NULL
      AND event IN ('property.published','property.updated','property.hidden','property.media.uploaded')
      AND (event <> 'property.media.uploaded' OR COALESCE((payload->>'retryAt')::timestamptz,now()) <= now())
      ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
    `);
    if (!event) return false;
    if (event.event === 'property.media.uploaded') {
      await db.query('SAVEPOINT process_photo');
      try {
        await processMedia(db,event.aggregate_id);
      } catch {
        await db.query('ROLLBACK TO SAVEPOINT process_photo');
        const attempts = Number(event.payload.attempts ?? 0) + 1;
        if (attempts < 8) {
          const retryAt = new Date(Date.now() + 1000 * 2 ** attempts).toISOString();
          await db.query('UPDATE outbox_events SET payload=$2 WHERE id=$1',[event.id,{attempts,retryAt}]);
          return true;
        }
        await db.query("UPDATE media_assets SET status='FAILED' WHERE id=$1 AND status='UPLOADED'",[event.aggregate_id]);
      }
    } else await applyPublication(db,event.payload);
    await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1',[event.id]);
    return true;
  });
}

export async function maintainProperties() {
  const expired = await transaction(expireListings);
  const cleaned = await transaction(async db => {
    const {rows} = await db.query(`
      SELECT id,status,revoked_at,originals_deleted_at,variants_deleted_at,
        created_at < now()-interval '6 minutes' AS upload_url_expired FROM media_assets
      WHERE (originals_deleted_at IS NULL
          AND (((revoked_at IS NOT NULL OR status='ABANDONED') AND created_at < now()-interval '6 minutes')
            OR (status IN ('INTENT','FAILED') AND created_at < now()-interval '24 hours')
            OR (status='READY' AND created_at < now()-interval '30 days')))
        OR (variants_deleted_at IS NULL AND (revoked_at IS NOT NULL OR status='ABANDONED'
          OR (status='FAILED' AND created_at < now()-interval '24 hours')))
      ORDER BY revoked_at DESC NULLS LAST,created_at LIMIT 50 FOR UPDATE SKIP LOCKED
    `);
    for (const row of rows) {
      const removeOriginal = !row.originals_deleted_at && row.upload_url_expired;
      if (removeOriginal) await deleteUpload(row.id);
      const removeVariants = !row.variants_deleted_at && (row.revoked_at || row.status !== 'READY');
      if (removeVariants) await deleteVariants(row.id);
      await db.query(`
        UPDATE media_assets SET originals_deleted_at=CASE WHEN $3 THEN now() ELSE originals_deleted_at END,
          variants_deleted_at=CASE WHEN $2 THEN now() ELSE variants_deleted_at END,
          status=CASE WHEN status='INTENT' THEN 'ABANDONED' ELSE status END
        WHERE id=$1
      `,[row.id,Boolean(removeVariants),Boolean(removeOriginal)]);
    }
    await db.query("DELETE FROM idempotency_records WHERE expires_at <= now() AND scope LIKE 'properties.create:%'");
    return rows.length;
  });
  return {expired,cleaned};
}
