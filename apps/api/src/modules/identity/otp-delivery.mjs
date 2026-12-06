import {transact} from './accounts.mjs';
import {challengeCode} from './phone.mjs';

/** @typedef {{send(message: {challengeId: string, phone: string, code: string}): Promise<void>}} OtpSender */

/**
 * Processes one outbox event. The injected sender stays outside the HTTP handler.
 * @param {import('pg').Pool} pool
 * @param {OtpSender} sender
 * @param {string} [challengeId] Selects the isolated fixture when used in a test.
 */
export function deliverNextOtp(pool, sender, challengeId) {
  return transact(pool, async client => {
    const {rows: [event]} = await client.query(`
      SELECT e.id, e.aggregate_id AS challenge_id, c.phone_e164, c.expires_at > now()
        AND c.consumed_at IS NULL AS deliverable
      FROM outbox_events e LEFT JOIN otp_challenges c ON e.aggregate_id = c.id
      WHERE e.event = 'identity.otp_requested' AND e.processed_at IS NULL
        AND ($1::uuid IS NULL OR e.aggregate_id = $1)
      ORDER BY e.created_at, e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
    `, [challengeId ?? null]);
    if (!event) return false;
    let result = 'obsolete';
    if (event.deliverable) {
      const code = challengeCode(event.challenge_id);
      try {
        await sender.send({challengeId: event.challenge_id, phone: event.phone_e164, code});
        result = 'submitted';
      } catch {
        result = 'failed';
      }
    }
    await client.query(`
      UPDATE outbox_events SET processed_at = now(), payload = jsonb_build_object('result', $2::text) WHERE id = $1
    `, [event.id, result]);
    return true;
  });
}
