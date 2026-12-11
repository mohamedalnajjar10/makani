import {randomUUID} from 'node:crypto';
import {GoneException, NotFoundException} from '@nestjs/common';
import {propertyEventV1, publicPropertyV1} from '@makani/validation';
import {authorize, propertyPool} from './repository.mjs';

/** @typedef {import('pg').PoolClient} Client */
/** @typedef {import('pg').QueryResultRow} Row */
export const publicPropertyEligibility = `p.status = 'PUBLISHED' AND p.expires_at > statement_timestamp()
  AND r.state = 'APPROVED' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL`;

/** @param {Client | typeof propertyPool} db @param {string} key @param {boolean} byRef */
async function project(db, key, byRef) {
  const {rows: [row]} = await db.query(`
    SELECT p.*, r.content, r.price_egp, r.rent_period, r.public_location, a.images
    FROM properties p JOIN users u ON u.id = p.owner_id
    JOIN property_revisions r ON r.id = p.live_revision_id AND r.property_id = p.id
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'blurhash', m.blurhash)
        ORDER BY rm.sort_order), '[]'::jsonb) AS images
      FROM revision_media rm JOIN media_assets m ON m.id = rm.media_id
      WHERE rm.revision_id = r.id AND m.property_id = p.id AND m.status = 'READY' AND m.revoked_at IS NULL
    ) a
    WHERE ${byRef ? 'p.ref' : 'p.id'} = $1 AND ${publicPropertyEligibility}
  `, [key]);
  if (!row) return null;
  return publicPropertyV1.parse({
    propertyId: row.id, ref: row.ref, revisionId: row.live_revision_id, version: row.version,
    purpose: row.purpose, categoryId: row.category_id, title: row.content.title, description: row.content.description,
    location: row.public_location, priceEgp: row.price_egp, rentPeriod: row.rent_period ?? row.content.rentPeriod,
    images: row.images.map((/** @type {{id: string, blurhash: string}} */ image) => ({
      ...image, variants: {
        thumb: '/v1/public/property-media/' + image.id + '/thumb',
        md: '/v1/public/property-media/' + image.id + '/md',
        lg: '/v1/public/property-media/' + image.id + '/lg',
      },
    })),
    canonicalPath: {ar: '/ar/property/' + row.ref, en: '/en/property/' + row.ref},
    expiresAt: row.expires_at.toISOString(),
  });
}

/** @param {string} ref */
export async function readPublic(ref) {
  authorize(null, 'read', 'PublicProperty');
  const data = await project(propertyPool, ref, true);
  if (data) return data;
  const {rows:[unavailable]} = await propertyPool.query(`
    SELECT CASE
      WHEN u.status <> 'ACTIVE' OR u.deleted_at IS NOT NULL OR p.status = 'ARCHIVED' THEN 'PROPERTY_GONE'
      WHEN p.status = 'SOLD' THEN 'PROPERTY_SOLD'
      WHEN p.status = 'RENTED' THEN 'PROPERTY_RENTED'
      WHEN p.status = 'EXPIRED' OR p.expires_at <= statement_timestamp() THEN 'PROPERTY_EXPIRED'
    END AS code
    FROM properties p JOIN users u ON u.id=p.owner_id
    WHERE p.ref=$1 AND p.live_revision_id IS NOT NULL AND p.status <> 'SUSPENDED'
  `,[ref]);
  if (unavailable?.code) throw new GoneException({code:unavailable.code});
  throw new NotFoundException();
}

/** @param {string} id */
export async function requirePublicPhoto(id) {
  authorize(null, 'read', 'PublicProperty');
  const {rowCount} = await propertyPool.query(`
    SELECT 1 FROM media_assets m JOIN revision_media rm ON rm.media_id = m.id
    JOIN property_revisions r ON r.id = rm.revision_id
    JOIN properties p ON p.id = m.property_id AND p.live_revision_id = r.id AND r.property_id = p.id
    JOIN users u ON u.id = p.owner_id
    WHERE m.id = $1 AND m.status = 'READY' AND m.revoked_at IS NULL AND ${publicPropertyEligibility}
  `, [id]);
  if (!rowCount) throw new NotFoundException();
}

/** @param {Client} db @param {Row} previous @param {Row} current @param {boolean} [refreshImages] */
export async function emitPublication(db, previous, current, refreshImages = false) {
  const wasPublished = previous.status === 'PUBLISHED';
  if (!wasPublished && current.status !== 'PUBLISHED') return;
  if (!refreshImages && wasPublished && current.status === 'PUBLISHED' && previous.live_revision_id === current.live_revision_id &&
      previous.expires_at?.getTime() === current.expires_at?.getTime()) return;
  const projection = await project(db, current.id, false);
  const type = projection ? (wasPublished && previous.unexpired ? 'property.updated' : 'property.published') : 'property.hidden';
  const event = propertyEventV1.parse({
    schemaVersion: 1, eventId: randomUUID(), type, occurredAt: new Date().toISOString(),
    propertyId: current.id, version: current.version, projection,
  });
  await db.query('INSERT INTO outbox_events (id,event,aggregate_id,payload) VALUES ($1,$2,$3,$4)',
    [event.eventId, event.type, event.propertyId, event]);
}

/** @param {Client} db @param {unknown} payload */
export async function applyPublication(db, payload) {
  const event = propertyEventV1.parse(payload);
  await db.query(`
    INSERT INTO property_publication(property_id,version,projection,expires_at) VALUES ($1,$2,$3,$4)
    ON CONFLICT (property_id) DO UPDATE SET version = EXCLUDED.version, projection = EXCLUDED.projection, expires_at = EXCLUDED.expires_at
    WHERE property_publication.version < EXCLUDED.version
  `, [event.propertyId, event.version, event.projection, event.projection?.expiresAt ?? null]);
}
