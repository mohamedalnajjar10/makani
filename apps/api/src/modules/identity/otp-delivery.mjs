import {randomUUID} from 'node:crypto';
import {transact} from './accounts.mjs';
import {deliverableChallengeCode} from './phone.mjs';
import {DeliveryInconclusive, DeliveryRejected} from './otp-providers.mjs';

/**
 * @typedef {{send(message: {challengeId: string, phone: string, code: string}): Promise<{status: string, messageId?: string | null} | void>}} OtpSender
 * @typedef {{whatsapp: OtpSender, sms?: OtpSender, queueSmsFallback?: boolean}} OtpAdapters
 */

/**
 * Processes one primary OTP outbox event using Claim -> External Send (outside DB tx) -> Finalize.
 * Keeps PostgreSQL transactions short and prevents duplicate paid sends if a DB commit fails.
 * @param {import('pg').Pool} pool
 * @param {OtpSender | OtpAdapters} senderOrAdapters
 * @param {string} [challengeId] Selects the isolated fixture when used in a test.
 */
export async function deliverNextOtp(pool, senderOrAdapters, challengeId) {
  const isAdapterPair = 'whatsapp' in senderOrAdapters;
  const primary = isAdapterPair ? senderOrAdapters.whatsapp : senderOrAdapters;
  const allowFallbackQueue = isAdapterPair ? Boolean(senderOrAdapters.sms || senderOrAdapters.queueSmsFallback) : false;
  const lease = randomUUID();

  // Phase 1: Claim outbox row and validate challenge eligibility in a short transaction.
  const claimed = await transact(pool, async client => {
    const {rows: [event]} = await client.query(`
      SELECT e.id, e.aggregate_id AS challenge_id, c.id AS existing_challenge, c.phone_e164, c.code_hash,
             c.expires_at > now() AND c.consumed_at IS NULL AS deliverable
      FROM outbox_events e LEFT JOIN otp_challenges c ON e.aggregate_id = c.id
      WHERE e.event = 'identity.otp_live_requested' AND e.processed_at IS NULL
        AND COALESCE(e.mail_available_at, now()) <= now()
        AND ($1::uuid IS NULL OR e.aggregate_id = $1)
      ORDER BY e.created_at, e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
    `, [challengeId ?? null]);
    if (!event) return null;

    if (!event.existing_challenge) {
      await client.query("UPDATE outbox_events SET processed_at=now(), payload='{\"result\":\"obsolete\"}'::jsonb WHERE id=$1", [event.id]);
      return {done: true};
    }
    await client.query(`
      INSERT INTO otp_deliveries (challenge_id) VALUES ($1) ON CONFLICT (challenge_id) DO NOTHING
    `, [event.challenge_id]);
    await client.query('SELECT challenge_id FROM otp_deliveries WHERE challenge_id = $1 FOR UPDATE', [event.challenge_id]);

    const code = event.deliverable ? deliverableChallengeCode(event.challenge_id, event.code_hash) : null;
    if (!code) {
      await client.query(`
        UPDATE otp_deliveries SET whatsapp_status = 'OBSOLETE', fallback_status = 'SKIPPED', updated_at = now()
        WHERE challenge_id = $1
      `, [event.challenge_id]);
      await client.query("UPDATE outbox_events SET processed_at = now(), payload = '{\"result\":\"obsolete\"}'::jsonb WHERE id = $1", [event.id]);
      return {done: true};
    }

    await client.query(`
      UPDATE outbox_events SET mail_lease = $2, mail_available_at = now() + interval '60 seconds' WHERE id = $1
    `, [event.id, lease]);
    return {done: false, eventId: event.id, challengeId: event.challenge_id, phone: event.phone_e164, code};
  });

  if (!claimed) return false;
  if (claimed.done || !claimed.challengeId || !claimed.code) return true;

  // Phase 2: Call external Meta WhatsApp API OUTSIDE any database transaction (F-07).
  /** @type {{kind: 'accepted', result: string, messageId: string | null} | {kind: 'rejected'} | {kind: 'inconclusive', result: string}} */
  let outcome;
  try {
    const receipt = await primary.send({challengeId: claimed.challengeId, phone: claimed.phone, code: claimed.code});
    const messageId = receipt && typeof receipt === 'object' && typeof receipt.messageId === 'string'
      ? receipt.messageId : null;
    const result = receipt && typeof receipt === 'object' && receipt.status === 'accepted' ? 'accepted' : 'submitted';
    outcome = {kind: 'accepted', result, messageId};
  } catch (error) {
    if (error instanceof DeliveryRejected) {
      outcome = {kind: 'rejected'};
    } else if (error instanceof DeliveryInconclusive) {
      outcome = {kind: 'inconclusive', result: 'inconclusive'};
    } else {
      outcome = {kind: 'inconclusive', result: 'failed'};
    }
  }

  // Phase 3: Commit provider outcome and mark outbox row processed in a short transaction.
  await transact(pool, async client => {
    await client.query('SELECT challenge_id FROM otp_deliveries WHERE challenge_id = $1 FOR UPDATE', [claimed.challengeId]);
    let result = 'obsolete';
    if (outcome.kind === 'accepted') {
      result = outcome.result;
      await client.query(`
        UPDATE otp_deliveries
        SET whatsapp_status = 'ACCEPTED', whatsapp_message_id = COALESCE($2, whatsapp_message_id),
            whatsapp_accepted_at = now(), updated_at = now()
        WHERE challenge_id = $1
      `, [claimed.challengeId, outcome.messageId]);
    } else if (outcome.kind === 'rejected') {
      result = allowFallbackQueue ? 'rejected_fallback_queued' : 'rejected';
      await client.query(`
        UPDATE otp_deliveries
        SET whatsapp_status = 'REJECTED', whatsapp_failed_at = now(), updated_at = now(),
            fallback_status = CASE WHEN $2::boolean AND fallback_status = 'NONE' THEN 'QUEUED' ELSE fallback_status END,
            fallback_reason = CASE WHEN $2::boolean AND fallback_status = 'NONE' THEN 'WHATSAPP_REJECTED' ELSE fallback_reason END,
            fallback_queued_at = CASE WHEN $2::boolean AND fallback_status = 'NONE' THEN now() ELSE fallback_queued_at END
        WHERE challenge_id = $1
      `, [claimed.challengeId, allowFallbackQueue]);
      if (allowFallbackQueue) {
        await client.query(`
          INSERT INTO outbox_events (event, aggregate_id, payload)
          VALUES ('identity.otp_sms_fallback', $1, '{}'::jsonb)
        `, [claimed.challengeId]);
      }
    } else {
      result = outcome.result;
      await client.query(`
        UPDATE otp_deliveries SET whatsapp_status = 'INCONCLUSIVE', updated_at = now() WHERE challenge_id = $1
      `, [claimed.challengeId]);
    }
    await client.query(`
      UPDATE outbox_events SET processed_at = now(), mail_lease = NULL, payload = jsonb_build_object('result', $2::text)
      WHERE id = $1
    `, [claimed.eventId, result]);
  });
  return true;
}

/** @param {import('pg').Pool} pool @param {string} [challengeId] */
export function takeNextLocalOtp(pool, challengeId) {
  return transact(pool, async client => {
    const {rows: [event]} = await client.query(`
      SELECT e.id, c.id AS challenge_id, c.expires_at, c.code_hash,
        c.consumed_at IS NULL AND c.expires_at > now() AS active
      FROM outbox_events e LEFT JOIN otp_challenges c ON c.id = e.aggregate_id
      WHERE e.event = 'identity.otp_local_requested' AND e.processed_at IS NULL
        AND ($1::uuid IS NULL OR e.aggregate_id = $1)
      ORDER BY e.created_at, e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
    `, [challengeId ?? null]);
    if (!event) return null;
    const code = event.active ? deliverableChallengeCode(event.challenge_id, event.code_hash) : null;
    await client.query(`
      UPDATE outbox_events SET processed_at = now(), payload = jsonb_build_object('result', $2::text) WHERE id = $1
    `, [event.id, code ? 'collected' : 'obsolete']);
    return code ? {code, expiresAt: event.expires_at.toISOString()} : null;
  });
}

/**
 * Records a WhatsApp delivery webhook status transition idempotently.
 * A post-acceptance failure queues SMS fallback at most once if the challenge is still active and unconsumed.
 * @param {import('pg').Pool} pool
 * @param {{messageId: string, status: 'sent' | 'delivered' | 'read' | 'failed'}} update
 */
export function recordWhatsappDeliveryStatus(pool, update) {
  return transact(pool, async client => {
    const {rows: [delivery]} = await client.query(`
      SELECT d.challenge_id, d.whatsapp_status, d.fallback_status,
             c.consumed_at IS NULL AND c.expires_at > now() AS active
      FROM otp_deliveries d JOIN otp_challenges c ON c.id = d.challenge_id
      WHERE d.whatsapp_message_id = $1 FOR UPDATE OF d
    `, [update.messageId]);
    if (!delivery) return {handled: false, outcome: 'unknown'};

    if (update.status === 'sent') return {handled: true, outcome: 'ignored'};

    if (update.status === 'delivered' || update.status === 'read') {
      await client.query(`
        UPDATE otp_deliveries
        SET whatsapp_status = 'DELIVERED', whatsapp_delivered_at = COALESCE(whatsapp_delivered_at, now()),
            fallback_status = CASE WHEN fallback_status = 'NONE' THEN 'SKIPPED' ELSE fallback_status END,
            updated_at = now()
        WHERE challenge_id = $1
      `, [delivery.challenge_id]);
      return {handled: true, outcome: 'delivered'};
    }

    if (delivery.whatsapp_status === 'DELIVERED') {
      return {handled: true, outcome: 'already_delivered'};
    }

    if (delivery.fallback_status !== 'NONE') {
      await client.query(`
        UPDATE otp_deliveries SET whatsapp_status = 'FAILED', whatsapp_failed_at = COALESCE(whatsapp_failed_at, now()), updated_at = now()
        WHERE challenge_id = $1
      `, [delivery.challenge_id]);
      return {handled: true, outcome: 'duplicate_ignored'};
    }

    if (!delivery.active) {
      await client.query(`
        UPDATE otp_deliveries
        SET whatsapp_status = 'FAILED', whatsapp_failed_at = COALESCE(whatsapp_failed_at, now()),
            fallback_status = 'SKIPPED', updated_at = now()
        WHERE challenge_id = $1
      `, [delivery.challenge_id]);
      return {handled: true, outcome: 'challenge_inactive'};
    }

    await client.query(`
      UPDATE otp_deliveries
      SET whatsapp_status = 'FAILED', whatsapp_failed_at = COALESCE(whatsapp_failed_at, now()),
          fallback_status = 'QUEUED', fallback_reason = 'WHATSAPP_DELIVERY_FAILED',
          fallback_queued_at = now(), updated_at = now()
      WHERE challenge_id = $1
    `, [delivery.challenge_id]);
    await client.query(`
      INSERT INTO outbox_events (event, aggregate_id, payload)
      VALUES ('identity.otp_sms_fallback', $1, '{}'::jsonb)
    `, [delivery.challenge_id]);
    return {handled: true, outcome: 'fallback_queued'};
  });
}

/**
 * Escalates WhatsApp OTP deliveries that were ACCEPTED or INCONCLUSIVE but not confirmed delivered within the SLA (30s).
 * Uses FOR UPDATE SKIP LOCKED + fallback_status='NONE' guard so concurrent workers never double-queue SMS.
 * @param {import('pg').Pool} pool
 * @param {{timeoutSeconds?: number, challengeId?: string}} [options]
 */
export function escalateTimedOutWhatsappOtps(pool, options = {}) {
  const timeoutSeconds = options.timeoutSeconds ?? 30;
  return transact(pool, async client => {
    const {rows} = await client.query(`
      SELECT d.challenge_id, c.consumed_at IS NULL AND c.expires_at > now() AS active
      FROM otp_deliveries d JOIN otp_challenges c ON c.id = d.challenge_id
      WHERE d.fallback_status = 'NONE'
        AND (
          (d.whatsapp_status = 'ACCEPTED' AND d.whatsapp_accepted_at <= now() - make_interval(secs => $1::double precision))
          OR (d.whatsapp_status = 'INCONCLUSIVE' AND d.updated_at <= now() - make_interval(secs => $1::double precision))
        )
        AND ($2::uuid IS NULL OR d.challenge_id = $2)
      ORDER BY COALESCE(d.whatsapp_accepted_at, d.updated_at) LIMIT 50 FOR UPDATE OF d SKIP LOCKED
    `, [timeoutSeconds, options.challengeId ?? null]);

    let queued = 0;
    for (const row of rows) {
      if (!row.active) {
        await client.query(`
          UPDATE otp_deliveries SET fallback_status = 'SKIPPED', updated_at = now() WHERE challenge_id = $1
        `, [row.challenge_id]);
        continue;
      }
      await client.query(`
        UPDATE otp_deliveries
        SET fallback_status = 'QUEUED', fallback_reason = 'WHATSAPP_TIMEOUT',
            fallback_queued_at = now(), updated_at = now()
        WHERE challenge_id = $1
      `, [row.challenge_id]);
      await client.query(`
        INSERT INTO outbox_events (event, aggregate_id, payload)
        VALUES ('identity.otp_sms_fallback', $1, '{}'::jsonb)
      `, [row.challenge_id]);
      queued++;
    }
    return queued;
  });
}

/**
 * Delivers one queued SMS fallback outbox event strictly at most once,
 * executing the external Twilio API call outside any PostgreSQL transaction.
 * @param {import('pg').Pool} pool
 * @param {OtpSender} smsSender
 * @param {string} [challengeId]
 */
export async function deliverNextSmsFallback(pool, smsSender, challengeId) {
  const lease = randomUUID();

  // Phase 1: Claim outbox row and verify challenge + non-delivered WhatsApp status.
  const claimed = await transact(pool, async client => {
    const {rows: [event]} = await client.query(`
      SELECT e.id, e.aggregate_id AS challenge_id, c.phone_e164, c.code_hash,
             c.expires_at > now() AND c.consumed_at IS NULL AS active
      FROM outbox_events e LEFT JOIN otp_challenges c ON e.aggregate_id = c.id
      WHERE e.event = 'identity.otp_sms_fallback' AND e.processed_at IS NULL
        AND COALESCE(e.mail_available_at, now()) <= now()
        AND ($1::uuid IS NULL OR e.aggregate_id = $1)
      ORDER BY e.created_at, e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
    `, [challengeId ?? null]);
    if (!event) return null;

    const {rows: [delivery]} = await client.query(`
      SELECT whatsapp_status, fallback_status FROM otp_deliveries WHERE challenge_id = $1 FOR UPDATE
    `, [event.challenge_id]);

    const code = event.active ? deliverableChallengeCode(event.challenge_id, event.code_hash) : null;
    if (!code || !delivery || delivery.whatsapp_status === 'DELIVERED' || delivery.fallback_status !== 'QUEUED') {
      if (delivery?.fallback_status === 'QUEUED') {
        await client.query(`
          UPDATE otp_deliveries SET fallback_status = 'SKIPPED', updated_at = now() WHERE challenge_id = $1
        `, [event.challenge_id]);
      }
      await client.query("UPDATE outbox_events SET processed_at = now(), payload = '{\"result\":\"obsolete\"}'::jsonb WHERE id = $1", [event.id]);
      return {done: true};
    }

    await client.query(`
      UPDATE outbox_events SET mail_lease = $2, mail_available_at = now() + interval '60 seconds' WHERE id = $1
    `, [event.id, lease]);
    return {done: false, eventId: event.id, challengeId: event.challenge_id, phone: event.phone_e164, code};
  });

  if (!claimed) return false;
  if (claimed.done || !claimed.challengeId || !claimed.code) return true;

  // Phase 2: Invoke external SMS provider OUTSIDE any DB transaction (F-07).
  let succeeded = false;
  try {
    await smsSender.send({challengeId: claimed.challengeId, phone: claimed.phone, code: claimed.code});
    succeeded = true;
  } catch {
    succeeded = false;
  }

  // Phase 3: Persist SMS delivery state atomically.
  await transact(pool, async client => {
    if (succeeded) {
      await client.query(`
        UPDATE otp_deliveries SET fallback_status = 'SUBMITTED', fallback_submitted_at = now(), updated_at = now()
        WHERE challenge_id = $1
      `, [claimed.challengeId]);
      await client.query("UPDATE otp_challenges SET channel = 'SMS' WHERE id = $1", [claimed.challengeId]);
    } else {
      await client.query(`
        UPDATE otp_deliveries SET fallback_status = 'FAILED', updated_at = now() WHERE challenge_id = $1
      `, [claimed.challengeId]);
    }
    await client.query(`
      UPDATE outbox_events SET processed_at = now(), mail_lease = NULL, payload = jsonb_build_object('result', $2::text)
      WHERE id = $1
    `, [claimed.eventId, succeeded ? 'submitted' : 'failed']);
  });
  return true;
}
