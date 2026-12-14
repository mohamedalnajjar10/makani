import {lockActiveUser} from '../identity/index.mjs';
import {createHash} from 'node:crypto';
import {ConflictException, NotFoundException} from '@nestjs/common';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';

/** @typedef {import('zod').infer<typeof import('@makani/validation').savedSearchSettings>} Settings */

const columns = `id, name, filters, locale, frequency, notify_price_drops AS "notifyPriceDrops",
  is_active AS active, created_at AS "createdAt"`;
const hashJson = (/** @type {unknown} */ value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** @param {string} userId @param {string | undefined} cursor */
export function listSavedSearches(userId, cursor) {
  return propertyPool.query(`SELECT ${columns} FROM saved_searches
    WHERE user_id = $1 AND ($2::uuid IS NULL OR id < $2) ORDER BY id DESC LIMIT 21`, [userId, cursor ?? null]);
}

/** @param {string} userId @param {string} id */
export function getSavedSearch(userId, id) {
  return propertyPool.query(`SELECT ${columns} FROM saved_searches WHERE user_id = $1 AND id = $2`, [userId, id]);
}

/** @param {string} userId @param {Settings} settings @param {string} key */
export function createSavedSearch(userId, settings, key) {
  const scope = 'saved-searches.create:' + userId;
  const keyHash = hashJson(key);
  const requestHash = hashJson(settings);
  return transaction(async db => {
    await lockActiveUser(db,userId);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [scope + ':' + keyHash]);
    const args = [scope, keyHash];
    const {rows: [prior]} = await db.query(`SELECT resource_id, request_hash FROM idempotency_records
      WHERE scope = $1 AND key_hash = $2 AND expires_at > statement_timestamp()`, args);
    if (prior) {
      if (prior.request_hash !== requestHash) throw new ConflictException({code: 'IDEMPOTENCY_KEY_REUSED'});
      const {rows: [saved]} = await db.query(`SELECT ${columns} FROM saved_searches WHERE user_id = $1 AND id = $2`, [userId, prior.resource_id]);
      if (!saved) throw new NotFoundException();
      return saved;
    }
    await db.query('DELETE FROM idempotency_records WHERE scope = $1 AND key_hash = $2', args);
    const {rows: [existingCount]} = await db.query('SELECT count(*)::int AS total FROM saved_searches WHERE user_id = $1', [userId]);
    if (existingCount.total >= 50) throw new ConflictException({code: 'SAVED_SEARCH_LIMIT'});
    const {rows: [saved]} = await db.query(`
      INSERT INTO saved_searches (user_id, name, filters, filters_hash, locale, frequency, notify_price_drops, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${columns}
    `, [userId, settings.name, settings.filters, hashJson(settings.filters), settings.locale,
      settings.frequency, settings.notifyPriceDrops, settings.active]);
    await db.query(`INSERT INTO idempotency_records (scope, key_hash, request_hash, resource_id, expires_at)
      VALUES ($1, $2, $3, $4, now() + interval '48 hours')`, [...args, requestHash, saved.id]);
    return saved;
  });
}

/** @param {string} userId @param {string} id @param {Partial<Settings>} settings */
export function patchSavedSearch(userId, id, settings) {
  return propertyPool.query(`
    UPDATE saved_searches SET name=COALESCE($3,name), filters=COALESCE($4,filters),
      filters_hash=COALESCE($5,filters_hash), locale=COALESCE($6,locale), frequency=COALESCE($7,frequency),
      notify_price_drops=COALESCE($8,notify_price_drops), is_active=COALESCE($9,is_active)
    WHERE user_id=$1 AND id=$2 RETURNING ${columns}
  `, [userId, id, settings.name, settings.filters, settings.filters ? hashJson(settings.filters) : null,
    settings.locale, settings.frequency, settings.notifyPriceDrops, settings.active]);
}

/** @param {string} userId @param {string} id */
export function deleteSavedSearch(userId, id) {
  return propertyPool.query('DELETE FROM saved_searches WHERE user_id=$1 AND id=$2', [userId, id]);
}
