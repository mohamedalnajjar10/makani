/** @param {import('pg').Pool} pool @param {string} id */
export async function deleteAccount(pool, id) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const changed = await db.query(`
      UPDATE users
      SET status = 'DELETED',
          deletion_requested_at = COALESCE(deletion_requested_at, now()),
          deleted_at = now(),
          token_version = token_version + 1,
          full_name = 'Deleted account',
          email = NULL,
          phone_e164 = NULL,
          password_hash = NULL,
          email_verified_at = NULL,
          phone_verified_at = NULL
      WHERE id = $1 AND status = 'ACTIVE'
    `, [id]);

    if (changed.rowCount) {
      for (const table of ['refresh_tokens', 'oauth_accounts', 'lister_profiles', 'saved_searches', 'favorites', 'otp_challenges', 'admin_totp', 'admin_step_up']) {
        await db.query('DELETE FROM ' + table + ' WHERE user_id = $1', [id]);
      }

      await db.query(`
        WITH archived AS (
          UPDATE properties SET status = 'ARCHIVED', version = version + 1
          WHERE owner_id = $1 AND status <> 'ARCHIVED'
          RETURNING id, version
        )
        INSERT INTO outbox_events (id, event, aggregate_id, payload)
        SELECT event_id, 'property.hidden', id,
          jsonb_build_object(
            'schemaVersion', 1,
            'eventId', event_id,
            'type', 'property.hidden',
            'propertyId', id,
            'version', version,
            'projection', NULL,
            'occurredAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          )
        FROM (SELECT *, uuidv7() AS event_id FROM archived) events
      `, [id]);

      await db.query(`
        UPDATE property_revisions r
        SET content = (r.content #- '{location,pin}') #- '{location,address}'
        FROM properties p
        WHERE r.property_id = p.id AND p.owner_id = $1
      `, [id]);

      await db.query(
        'UPDATE media_assets SET revoked_at = now(), revoked_reason = COALESCE(revoked_reason, $2) WHERE owner_id = $1 AND revoked_at IS NULL',
        [id, 'Account deleted'],
      );

      await db.query(`
        WITH cancelled AS (
          UPDATE viewing_requests
          SET status = 'CANCELLED', version = version + 1, updated_at = now(),
              cancelled_by = $1, cancel_reason = 'Account deleted'
          WHERE (seeker_id = $1 OR owner_id = $1)
            AND status IN ('REQUESTED', 'ALTERNATIVE_PROPOSED', 'CONFIRMED')
          RETURNING id, version
        ), events AS (
          INSERT INTO viewing_events (request_id, actor_id, action, version)
          SELECT id, $1, 'CANCELLED', version FROM cancelled
          RETURNING id, request_id, version
        )
        INSERT INTO outbox_events (id, event, aggregate_id, payload)
        SELECT id, 'viewing.changed', request_id,
          jsonb_build_object('schemaVersion', 1, 'requestId', request_id,
            'actorId', $1::uuid, 'action', 'CANCELLED', 'version', version)
        FROM events
      `, [id]);

      await db.query("UPDATE viewing_requests SET contact_phone = '+201000000000', message = NULL WHERE seeker_id = $1", [id]);
      await db.query('UPDATE lead_events SET actor_id = NULL WHERE actor_id = $1', [id]);
      await db.query("UPDATE plan_requests SET phone = '', agency = NULL, note = NULL, status = CASE WHEN status = 'NEW' THEN 'DECLINED' ELSE status END WHERE user_id = $1", [id]);
      await db.query("UPDATE user_plan_assignments SET status = 'REVOKED' WHERE user_id = $1 AND status = 'ACTIVE'", [id]);

      await db.query(`
        WITH placements AS (
          UPDATE feature_placements f SET status = 'REVOKED'
          FROM properties p
          WHERE f.property_id = p.id AND p.owner_id = $1 AND f.status IN ('SCHEDULED', 'ACTIVE')
          RETURNING f.id, f.property_id
        )
        INSERT INTO outbox_events (event, aggregate_id, payload)
        SELECT 'feature_placement.changed', property_id,
          jsonb_build_object('schemaVersion', 1, 'placementId', id, 'status', 'REVOKED')
        FROM placements
      `, [id]);

      await db.query("INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'identity.deleted', $1::uuid)", [id]);
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
