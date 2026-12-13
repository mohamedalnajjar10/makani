import pg from 'pg';
import {ConflictException, NotFoundException} from '@nestjs/common';
import {ForbiddenError, subject} from '@casl/ability';
import {defineAbilityFor} from '../identity/index.mjs';

/** @typedef {import('pg').PoolClient} Client */
/** @typedef {{id: string, role: string, phone_verified_at?: unknown}} Actor */
/** @typedef {import('pg').QueryResultRow} Row */
export const propertyPool = new pg.Pool({connectionTimeoutMillis:3000,max:8,
  allowExitOnIdle: true,
  statement_timeout: 5000,
  connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
});

/** @template T @param {(db: Client) => Promise<T>} operation @returns {Promise<T>} */
export async function transaction(operation) {
  const db = await propertyPool.connect();
  try {
    await db.query('BEGIN');
    const result = await operation(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

/** @param {Actor | null} actor @param {string} action @param {string} resource */
export function authorize(actor, action, resource) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan(action, resource);
}

/** @param {Client | pg.Pool} db @param {string} id @param {Actor} actor @param {'owner' | 'review'} access @param {boolean | 'share'} lock */
export async function propertyRow(db, id, actor, access, lock) {
  authorize(actor, access === 'owner' ? 'update' : 'review', 'Property');
  const {rows: [row]} = await db.query(
    'SELECT p.*, p.expires_at > statement_timestamp() AS unexpired FROM properties p WHERE id = $1 ' + (lock === 'share' ? 'FOR SHARE' : lock ? 'FOR UPDATE' : ''),
    [id],
  );
  if (!row || (access === 'owner' && row.owner_id !== actor.id)) throw new NotFoundException();
  if (access === 'owner') {
    ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('update', subject('Property', {ownerId: row.owner_id}));
  }
  return row;
}

/** @param {Row} row @param {number} version */
export function checkVersion(row, version) {
  if (row.version !== version) throw new ConflictException({code: 'STALE_PROPERTY_VERSION'});
}

/** @param {Client | pg.Pool} db @param {string | null} id */
export async function revision(db, id) {
  if (!id) return null;
  const {rows: [row]} = await db.query(`
    SELECT r.*, ARRAY(SELECT rm.media_id FROM revision_media rm WHERE rm.revision_id = r.id ORDER BY rm.sort_order) AS photos
    FROM property_revisions r WHERE r.id = $1
  `, [id]);
  return row ?? null;
}

/** @param {Row} row @param {Row | null} editor */
export function summary(row, editor) {
  return {
    id: row.id, ref: row.ref, categoryId: row.category_id, purpose: row.purpose, version: row.version,
    status: row.status === 'PUBLISHED' && !row.unexpired ? 'EXPIRED' : row.status,
    liveRevisionId: row.live_revision_id, expiresAt: row.expires_at?.toISOString() ?? null,
    editor: editor ? {id: editor.id, state: editor.state, content: editor.content, photos: editor.photos, reason: editor.reason} : null,
  };
}

/** @param {Client | pg.Pool} db @param {Row} row */
export async function detail(db, row) {
  const editor = await revision(db, row.editor_id ?? row.live_revision_id);
  const {rows: media} = await db.query(`
    SELECT id, CASE WHEN revoked_at IS NULL THEN status ELSE 'ABANDONED' END AS status, duplicate
    FROM media_assets WHERE property_id = $1 AND status <> 'ABANDONED'
      AND (uploaded_for = $2 OR id = ANY($3::uuid[]))
    ORDER BY id
  `, [row.id, row.editor_id, editor?.photos ?? []]);
  const {rows: history} = await db.query(`
    SELECT version, from_status AS "fromStatus", to_status AS "toStatus", action, reason, created_at AS "occurredAt"
    FROM property_status_history WHERE property_id=$1 ORDER BY version DESC LIMIT 30
  `,[row.id]);
  return {...summary(row, editor),media,history:history.map(entry=>({...entry,occurredAt:entry.occurredAt.toISOString()}))};
}

/** @param {Actor} actor @param {string | null} cursor */
export async function listProperties(actor, cursor) {
  authorize(actor, 'update', 'Property');
  const [page, counts] = await Promise.all([
    propertyPool.query(`
      SELECT p.*, p.expires_at > now() AS unexpired, to_jsonb(r) AS editor
      FROM properties p LEFT JOIN property_revisions r ON r.id = COALESCE(p.editor_id,p.live_revision_id)
      WHERE p.owner_id = $1 AND ($2::uuid IS NULL OR p.id < $2) ORDER BY p.id DESC LIMIT 21
    `, [actor.id, cursor]),
    propertyPool.query(`
      SELECT CASE WHEN status = 'PUBLISHED' AND expires_at <= now() THEN 'EXPIRED' ELSE status END AS status,
        count(*)::int AS count FROM properties WHERE owner_id = $1 GROUP BY 1
    `, [actor.id]),
  ]);
  const items = page.rows.slice(0, 20).map(row => summary(row, row.editor ? {...row.editor, photos: []} : null));
  return {items, next: page.rows.length > 20 ? items.at(-1)?.id : null,
    stats: Object.fromEntries(counts.rows.map(row => [row.status, row.count]))};
}
