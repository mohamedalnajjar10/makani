import {ForbiddenException} from '@nestjs/common';
import {transact} from '../../database.mjs';
/** @param {import('pg').Pool} pool @param {string} id */
export async function deleteAccount(pool, id) {
  return transact(pool,async db=>{
    const {rows: [existing]} = await db.query('SELECT role, status FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (existing?.role === 'ADMIN') throw new ForbiddenException({code: 'ADMIN_SELF_DELETE_FORBIDDEN'});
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
        DELETE FROM moderation_locks ml
        USING property_revisions r, properties p
        WHERE ml.revision_id = r.id AND r.property_id = p.id AND p.owner_id = $1
      `, [id]);

      await db.query(`
        UPDATE property_revisions r
        SET state = 'WITHDRAWN'
        FROM properties p
        WHERE r.property_id = p.id AND p.owner_id = $1
          AND r.state IN ('EDITING', 'SUBMITTED', 'CHANGES_REQUESTED')
      `, [id]);

      await db.query(`
        WITH prior AS (
          SELECT id, status, editor_id, live_revision_id FROM properties
          WHERE owner_id = $1 AND status <> 'ARCHIVED'
          FOR UPDATE
        ), archived AS (
          UPDATE properties p SET status = 'ARCHIVED', editor_id = NULL, version = p.version + 1
          FROM prior
          WHERE p.id = prior.id
          RETURNING p.id, p.version, prior.status AS from_status, COALESCE(prior.editor_id, prior.live_revision_id) AS rev_id
        ), history AS (
          INSERT INTO property_status_history (property_id, revision_id, version, from_status, to_status, action, actor_id, reason)
          SELECT id, rev_id, version, from_status, 'ARCHIVED', 'ACCOUNT_DELETED', $1, 'Account deleted'
          FROM archived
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

      await db.query('UPDATE properties SET editor_id = NULL WHERE owner_id = $1 AND editor_id IS NOT NULL', [id]);

      await db.query(`
        UPDATE property_revisions r
        SET public_location = NULL, content = (r.content #- '{location,pin}') #- '{location,address}'
        FROM properties p
        WHERE r.property_id = p.id AND p.owner_id = $1
      `, [id]);

      await db.query(`
        UPDATE outbox_events o SET payload=jsonb_set(jsonb_set(o.payload,
          '{projection,location,point}','null'),'{projection,location,precision}','"AREA_ONLY"')
        FROM properties p WHERE p.id=o.aggregate_id AND p.owner_id=$1
        AND o.event IN ('property.published','property.updated')
        AND o.payload #>> '{projection,location,precision}'='EXACT'
      `,[id]);
      await db.query('UPDATE property_publication SET projection=NULL WHERE property_id IN (SELECT id FROM properties WHERE owner_id=$1)',[id]);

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

      await db.query('UPDATE viewing_requests SET contact_phone = NULL, message = NULL WHERE seeker_id = $1', [id]);
      await db.query('UPDATE lead_events SET actor_id = NULL WHERE actor_id = $1', [id]);
      await db.query('UPDATE contact_reveals SET viewer_id = NULL, ip_hash = NULL, key_hash = NULL WHERE viewer_id = $1', [id]);
      await db.query(`
        UPDATE outbox_events
        SET payload = payload
          - CASE WHEN payload->>'viewerId' = $1 THEN 'viewerId' ELSE '' END
          - CASE WHEN payload->>'ownerId' = $1 THEN 'ownerId' ELSE '' END
        WHERE event = 'contact.revealed' AND (payload->>'viewerId' = $1 OR payload->>'ownerId' = $1)
      `, [id]);
      await db.query("UPDATE plan_requests SET phone = '', agency = NULL, note = NULL, status = CASE WHEN status = 'NEW' THEN 'DECLINED' ELSE status END WHERE user_id = $1", [id]);
      await db.query(`
        WITH revoked AS (
          UPDATE user_plan_assignments SET status = 'REVOKED'
          WHERE user_id = $1 AND status = 'ACTIVE' RETURNING id
        )
        INSERT INTO entitlement_ledger (user_id, credit_type, entry_type, delta, assignment_id, activity_key, actor_id)
        SELECT $1, l.credit_type, 'REVOKE', -sum(l.delta)::int, r.id, r.id || ':REVOKE:' || l.credit_type, $1
        FROM revoked r JOIN entitlement_ledger l ON l.assignment_id = r.id
        GROUP BY r.id, l.credit_type HAVING sum(l.delta) > 0
      `, [id]);
      await db.query(`
        UPDATE user_entitlements b SET balance = balances.amount, updated_at = now()
        FROM (
          SELECT credit_type, sum(delta)::int AS amount FROM entitlement_ledger
          WHERE user_id = $1 GROUP BY credit_type
        ) balances WHERE b.user_id = $1 AND b.credit_type = balances.credit_type
      `, [id]);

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
  });
}
