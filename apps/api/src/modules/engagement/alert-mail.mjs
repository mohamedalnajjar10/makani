import copy from '@makani/i18n/alerts.json' with {type: 'json'};
import {transaction} from '../../database.mjs';
import {publicPropertyEligibility} from '../properties/index.mjs';

/** @typedef {import('pg').QueryResultRow} Row */
/** @typedef {ReturnType<typeof import('./mailpit.mjs').mailpitTransport>} MailTransport */

/** @param {string} [savedSearchId] */
function claim(savedSearchId) {
  return transaction(async db => {
    await db.query(`
      UPDATE outbox_events o SET processed_at=now()
      WHERE o.event='saved_search.delivery_requested' AND o.processed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM saved_search_mail m WHERE m.id=o.id)
    `);
    const {rows: [mail]} = await db.query(`
      SELECT m.*, s.locale, s.name, u.email
      FROM saved_search_mail m
      JOIN outbox_events o ON o.id=m.id AND o.event='saved_search.delivery_requested' AND o.processed_at IS NULL
      JOIN saved_searches s ON s.id=m.saved_search_id JOIN users u ON u.id=s.user_id
      WHERE m.status IN ('QUEUED','SENDING') AND m.available_at<=now()
        AND ($1::uuid IS NULL OR s.id=$1)
        AND (m.status='SENDING' OR NOT EXISTS (
          SELECT 1 FROM saved_search_mail inflight WHERE inflight.saved_search_id=s.id AND inflight.status='SENDING'
        ))
      ORDER BY m.available_at,m.id LIMIT 1 FOR UPDATE OF s SKIP LOCKED
    `, [savedSearchId ?? null]);
    if (!mail) return null;
    const {rows: [claimed]} = await db.query(`
      UPDATE saved_search_mail SET status='SENDING', attempts=attempts+1,
        claimed_at=now(), available_at=now()+interval '90 seconds', last_error=NULL
      WHERE id=$1 RETURNING attempts
    `, [mail.id]);
    return {...mail, attempt: Number(claimed.attempts)};
  });
}

/** @param {Row} mail */
function prepare(mail) {
  return transaction(async db => {
    const {rows} = await db.query(`
      SELECT DISTINCT ON (d.property_id) d.id, d.trigger, p.ref, r.content->>'title' AS title,
        r.price_egp, recipient.email, s.locale, s.name
      FROM saved_search_deliveries d
      JOIN saved_search_mail m ON m.id=d.mail_id AND m.attempts=$2
      JOIN saved_searches s ON s.id=d.saved_search_id AND s.filters_hash=d.filters_hash
      JOIN users recipient ON recipient.id=d.user_id AND recipient.id=s.user_id
      JOIN properties p ON p.id=d.property_id
      JOIN users u ON u.id=p.owner_id
      JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id AND r.id=d.revision_id
      LEFT JOIN LATERAL (
        SELECT prior.price_at_send, prior.rent_period FROM saved_search_deliveries prior
        WHERE prior.saved_search_id=d.saved_search_id AND prior.property_id=d.property_id AND prior.status='SENT'
        ORDER BY prior.sent_at DESC,prior.id DESC LIMIT 1
      ) baseline ON true
      WHERE d.mail_id=$1 AND d.status IN ('QUEUED','SENDING') AND ${publicPropertyEligibility}
        AND s.is_active AND recipient.email IS NOT NULL AND recipient.status='ACTIVE' AND recipient.deleted_at IS NULL
        AND (d.trigger='NEW_MATCH' OR (s.notify_price_drops AND baseline.rent_period IS NOT DISTINCT FROM r.rent_period::text
          AND r.price_egp::numeric*100 <= baseline.price_at_send::numeric*95))
      ORDER BY d.property_id,d.id DESC
    `, [mail.id, mail.attempt]);
    await db.query(`
      UPDATE saved_search_deliveries SET status=CASE WHEN id=ANY($2::uuid[]) THEN 'SENDING'::saved_search_delivery_state
        ELSE 'SKIPPED'::saved_search_delivery_state END, claimed_at=now()
      WHERE mail_id=$1 AND status IN ('QUEUED','SENDING')
    `, [mail.id, rows.map(row => row.id)]);
    return rows;
  });
}

/** @param {Row} mail @param {string | null} providerId */
function finish(mail, providerId) {
  return transaction(async db => {
    const {rowCount} = await db.query(`
      UPDATE saved_search_mail SET status=$3, provider_message_id=$4, sent_at=CASE WHEN $4::text IS NULL THEN NULL ELSE now() END,
        last_error=NULL WHERE id=$1 AND attempts=$2 AND status='SENDING'
    `, [mail.id, mail.attempt, providerId ? 'SENT' : 'SKIPPED', providerId]);
    if (!rowCount) return;
    await db.query(`
      UPDATE saved_search_deliveries SET status=$2, sent_at=CASE WHEN $2::saved_search_delivery_state='SENT' THEN now() ELSE NULL END
      WHERE mail_id=$1 AND status='SENDING'
    `, [mail.id, providerId ? 'SENT' : 'SKIPPED']);
    await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1', [mail.id]);
  });
}

/** @param {MailTransport} transport @param {{origin: string, savedSearchId?: string, afterAcceptance?: () => void}} options */
export async function deliverSavedSearchMail(transport, {origin, savedSearchId, afterAcceptance}) {
  const mail = await claim(savedSearchId);
  if (!mail) return false;
  try {
    // Resolve previously accepted mail before preparing content again.
    let providerId = mail.attempt > 1 ? await transport.find(mail.id) : null;
    if (!providerId) {
      const items = await prepare(mail);
      const first = items[0];
      if (!first) {
        await finish(mail, null);
        return true;
      }
      const locale = first.locale === 'ar' ? 'ar' : 'en';
      const labels = copy[locale];
      const text = items.map(item => {
        const link = new URL('/' + locale + '/property/' + encodeURIComponent(item.ref), origin).href;
        const price = new Intl.NumberFormat(locale, {style: 'currency', currency: 'EGP', maximumFractionDigits: 0}).format(BigInt(item.price_egp));
        return `${item.trigger === 'PRICE_DROP' ? labels.priceDrop : labels.newMatch}: ${item.title}\n${price}\n${link}`;
      }).join('\n\n');
      providerId = await transport.send(mail.id, {
        to: first.email, subject: `${mail.group_key.startsWith('daily:') ? labels.daily : labels.instant} · ${first.name}`, text,
      });
      afterAcceptance?.();
    }
    await finish(mail, providerId);
    return true;
  } catch (error) {
    const MAX_ATTEMPTS = 5;
    await transaction(async db => {
      if (mail.attempt >= MAX_ATTEMPTS) {
        await db.query("UPDATE saved_search_mail SET status='FAILED', last_error='DELIVERY_EXHAUSTED' WHERE id=$1 AND attempts=$2",
          [mail.id, mail.attempt]);
        await db.query("UPDATE saved_search_deliveries SET status='FAILED' WHERE mail_id=$1 AND status='SENDING'", [mail.id]);
        await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1', [mail.id]);
      } else {
        await db.query("UPDATE saved_search_mail SET last_error='DELIVERY_UNCONFIRMED' WHERE id=$1 AND attempts=$2",
          [mail.id, mail.attempt]);
      }
    });
    throw error;
  }
}
