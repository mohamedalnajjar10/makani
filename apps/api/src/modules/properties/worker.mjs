import {randomUUID} from 'node:crypto';
import {propertyPool, transaction} from './repository.mjs';
import {applyPublication, publicPropertyEligibility} from './publication.mjs';
import {expireListings} from './lifecycle.mjs';
import {matchesUpload} from './media.mjs';
import {processPhoto} from './image.mjs';
import {deleteUpload, deleteVariants, fetchUpload, writeVariant} from './storage.mjs';

/**
 * Processes a claimed media asset OUTSIDE any PostgreSQL transaction so S3 download,
 * Sharp/HEIC decoding, and variant uploads never hold database locks or connections.
 * @param {{id: string, bytes: number, sha256: string, mime: 'image/jpeg'|'image/png'|'image/webp'|'image/heic'}} media
 */
async function processMediaOutsideTx(media) {
  const object = await fetchUpload(media.id).catch(error => {
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  });
  const bytes = object && object.ContentLength === media.bytes ? await object.Body?.transformToByteArray() : null;
  const input = bytes && Buffer.from(bytes);
  const photo = input && matchesUpload(input, media.sha256)
    ? await processPhoto(input, media.mime).catch(() => null)
    : null;
  if (!photo) return null;
  await Promise.all(photo.variants.map(variant =>
    writeVariant(media.id, /** @type {'thumb'|'md'|'lg'} */ (variant.size), variant.bytes)));
  return photo;
}

export async function relayPropertyEvent() {
  const lease = randomUUID();
  const claimed = await transaction(async db => {
    const {rows: [event]} = await db.query(`
      SELECT * FROM outbox_events
      WHERE processed_at IS NULL
        AND event IN (
          'property.published', 'property.updated', 'property.hidden',
          'property.media.uploaded', 'property.owner_banned', 'property.owner_changed'
        )
        AND COALESCE(mail_available_at, now()) <= now()
        AND (event <> 'property.media.uploaded' OR COALESCE((payload->>'retryAt')::timestamptz, now()) <= now())
      ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    `);
    if (!event) return null;

    if (event.event === 'property.media.uploaded') {
      const {rows: [media]} = await db.query('SELECT id, status, revoked_at, bytes, sha256, mime FROM media_assets WHERE id=$1', [event.aggregate_id]);
      if (media?.status !== 'UPLOADED' || media.revoked_at) {
        await db.query('UPDATE outbox_events SET processed_at=now(), mail_lease=NULL WHERE id=$1', [event.id]);
        return {done: true};
      }
      await db.query("UPDATE outbox_events SET mail_lease=$2, mail_available_at=now()+interval '90 seconds' WHERE id=$1", [event.id, lease]);
      return {done: false, event, media};
    }

    if (event.event === 'property.owner_banned' || event.event === 'property.owner_changed') {
      // Clear public projection if owner suspension/ban rendered the property ineligible (F-25).
      const {rowCount: stillEligible} = await db.query(`
        SELECT 1 FROM properties p JOIN users u ON u.id=p.owner_id
        WHERE p.id=$1 AND ${publicPropertyEligibility}
      `, [event.aggregate_id]);
      if (!stillEligible) {
        await db.query('UPDATE property_publication SET projection=NULL WHERE property_id=$1', [event.aggregate_id]);
      }
      await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1', [event.id]);
      return {done: true};
    }

    await applyPublication(db, event.payload);
    await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1', [event.id]);
    return {done: true};
  });

  if (!claimed) return false;
  if (claimed.done || !claimed.media || !claimed.event) return true;

  const {event, media} = claimed;
  try {
    const photo = await processMediaOutsideTx(media);
    await transaction(async db => {
      if (!photo) {
        await db.query("UPDATE media_assets SET status='FAILED' WHERE id=$1 AND status='UPLOADED'", [media.id]);
      } else {
        await db.query(`
          UPDATE media_assets m SET status='READY', blurhash=$2, phash=$3,
            duplicate=EXISTS (SELECT 1 FROM media_assets other WHERE other.owner_id=m.owner_id
              AND other.id<>m.id AND other.status='READY' AND other.phash IS NOT NULL
              AND bit_count(('x'||other.phash)::bit(64) # ('x'||$3)::bit(64)) <= 6)
          WHERE m.id=$1 AND m.status='UPLOADED' AND m.revoked_at IS NULL
        `, [media.id, photo.blurhash, photo.phash]);
      }
      await db.query('UPDATE outbox_events SET processed_at=now(), mail_lease=NULL WHERE id=$1 AND mail_lease=$2', [event.id, lease]);
    });
  } catch {
    await transaction(async db => {
      const attempts = Number(event.payload.attempts ?? 0) + 1;
      if (attempts < 8) {
        const retryAt = new Date(Date.now() + 1000 * 2 ** attempts).toISOString();
        await db.query(
          'UPDATE outbox_events SET payload=$2, mail_lease=NULL, mail_available_at=$3::timestamptz WHERE id=$1 AND mail_lease=$4',
          [event.id, {attempts, retryAt}, retryAt, lease],
        );
      } else {
        await db.query("UPDATE media_assets SET status='FAILED' WHERE id=$1 AND status='UPLOADED'", [media.id]);
        await db.query('UPDATE outbox_events SET processed_at=now(), mail_lease=NULL WHERE id=$1 AND mail_lease=$2', [event.id, lease]);
      }
    });
  }
  return true;
}

export async function maintainProperties() {
  const expired = await transaction(expireListings);

  // Select cleanup candidates in a short read, then run S3 deletes outside DB transactions (F-07).
  const {rows} = await propertyPool.query(`
    SELECT id, status, revoked_at, originals_deleted_at, variants_deleted_at,
      created_at < now()-interval '6 minutes' AS upload_url_expired
    FROM media_assets
    WHERE (originals_deleted_at IS NULL
        AND (((revoked_at IS NOT NULL OR status='ABANDONED') AND created_at < now()-interval '6 minutes')
          OR (status IN ('INTENT','FAILED') AND created_at < now()-interval '24 hours')
          OR (status='READY' AND created_at < now()-interval '30 days')))
      OR (variants_deleted_at IS NULL AND (revoked_at IS NOT NULL OR status='ABANDONED'
        OR (status='FAILED' AND created_at < now()-interval '24 hours')))
    ORDER BY revoked_at DESC NULLS LAST, created_at LIMIT 50
  `);

  let cleaned = 0;
  for (const row of rows) {
    const removeOriginal = !row.originals_deleted_at && row.upload_url_expired;
    const removeVariants = !row.variants_deleted_at && (row.revoked_at || row.status !== 'READY');
    let originalDeleted = false;
    let variantsDeleted = false;
    try {
      if (removeOriginal) {
        await deleteUpload(row.id);
        originalDeleted = true;
      }
      if (removeVariants) {
        await deleteVariants(row.id);
        variantsDeleted = true;
      }
    } catch {
      // Record whichever object deletion already succeeded so work is not lost on partial S3 outage.
    }
    if (originalDeleted || variantsDeleted || row.status === 'INTENT') {
      await propertyPool.query(`
        UPDATE media_assets SET
          originals_deleted_at = CASE WHEN $3 THEN COALESCE(originals_deleted_at, now()) ELSE originals_deleted_at END,
          variants_deleted_at = CASE WHEN $2 THEN COALESCE(variants_deleted_at, now()) ELSE variants_deleted_at END,
          status = CASE WHEN status='INTENT' THEN 'ABANDONED' ELSE status END
        WHERE id=$1
      `, [row.id, variantsDeleted, originalDeleted]);
      if (originalDeleted || variantsDeleted) cleaned++;
    }
  }

  // Purge ALL expired idempotency records across every scope plus expired admin_step_up grants (F-41).
  await propertyPool.query('DELETE FROM idempotency_records WHERE expires_at <= now()');
  await propertyPool.query('DELETE FROM admin_step_up WHERE expires_at <= now()');

  return {expired, cleaned};
}
