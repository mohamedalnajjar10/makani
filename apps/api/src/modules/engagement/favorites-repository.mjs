import {sharedPool as propertyPool} from '../../database.mjs';
import {publicPropertyEligibility} from '../properties/index.mjs';

const listing = `
  FROM properties p
  JOIN users u ON u.id = p.owner_id
  JOIN property_revisions r ON r.id = p.live_revision_id AND r.property_id = p.id`;

/** @param {string} userId @param {string | undefined} cursor */
export function listFavorites(userId, cursor) {
  return propertyPool.query(`
    SELECT p.id AS "propertyId", p.ref, r.content->>'title' AS title ${listing}
    JOIN favorites f ON f.property_id = p.id
    WHERE f.user_id = $1 AND ($2::uuid IS NULL OR f.property_id < $2)
      AND ${publicPropertyEligibility}
    ORDER BY f.property_id DESC LIMIT 21
  `, [userId, cursor ?? null]);
}

/** @param {string} userId @param {string} propertyId */
export function getFavorite(userId, propertyId) {
  return propertyPool.query(`
    SELECT 1 ${listing} JOIN favorites f ON f.property_id = p.id
    WHERE f.user_id = $1 AND f.property_id = $2 AND ${publicPropertyEligibility}
  `, [userId, propertyId]);
}

/** @param {string} userId @param {string} propertyId */
export function putFavorite(userId, propertyId) {
  return propertyPool.query(`
    WITH actor AS MATERIALIZED (SELECT id FROM users WHERE id=$1 AND status='ACTIVE' AND deleted_at IS NULL FOR SHARE),
    visible AS MATERIALIZED (SELECT p.id ${listing} WHERE EXISTS (SELECT 1 FROM actor) AND p.id = $2 AND ${publicPropertyEligibility}),
    inserted AS (
      INSERT INTO favorites (user_id, property_id) SELECT $1, id FROM visible
      ON CONFLICT (user_id, property_id) DO NOTHING
    )
    SELECT id FROM visible
  `, [userId, propertyId]);
}

/** @param {string} userId @param {string} propertyId */
export function deleteFavorite(userId, propertyId) {
  return propertyPool.query('DELETE FROM favorites WHERE user_id = $1 AND property_id = $2', [userId, propertyId]);
}
