import {createHash, createHmac} from 'node:crypto';
import {ForbiddenError} from '@casl/ability';
import {ConflictException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException} from '@nestjs/common';
import {contactResponse} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {transaction} from '../../database.mjs';
import {publicPropertyEligibility} from '../properties/index.mjs';

/** @typedef {import('zod').infer<typeof import('@makani/validation').contactInput>} ContactInput */

/** @param {string | undefined} token */
async function requireContactChallenge(token) {
  const {TURNSTILE_SECRET_KEY: secret, TURNSTILE_HOSTNAME: hostname} = process.env;
  if (!secret && process.env.NODE_ENV !== 'production') return;
  if (!secret || !hostname) throw new ServiceUnavailableException();
  if (!token) throw new UnauthorizedException();
  const url = process.env.NODE_ENV === 'test' && process.env.TURNSTILE_VERIFY_URL
    ? process.env.TURNSTILE_VERIFY_URL : 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  const result = await fetch(url, {method: 'POST', signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({secret, response: token})}).then(response => response.ok ? response.json() : null).catch(() => null);
  if (!result?.success || result.hostname !== hostname || result.action !== 'reveal-contact') throw new UnauthorizedException();
}

/** @param {{id: string, role: string}} actor @param {string} propertyId @param {ContactInput} input @param {string} key @param {string} ip */
export async function revealContact(actor, propertyId, input, key, ip) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('reveal', 'Contact');
  await requireContactChallenge(input.turnstile);
  const auditKey = process.env.CONTACT_AUDIT_KEY || (process.env.NODE_ENV !== 'production' && process.env.AUTH_SIGNING_KEY) || '';
  if (!/^[a-f0-9]{64}$/i.test(auditKey)) throw new ServiceUnavailableException();
  const ipHash = createHmac('sha256', Buffer.from(auditKey, 'hex')).update(ip).digest('hex');
  const keyHash = createHash('sha256').update(key).digest('hex');
  return transaction(async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['contact-reveal:' + actor.id]);
    const {rows: [target]} = await db.query(`
      SELECT u.phone_e164 AS phone, p.owner_id, p.ref, p.live_revision_id
      FROM properties p JOIN users u ON u.id=p.owner_id
      JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id
      JOIN users viewer ON viewer.id=$2 AND viewer.status='ACTIVE' AND viewer.deleted_at IS NULL
      WHERE p.id=$1 AND ${publicPropertyEligibility} AND u.phone_verified_at IS NOT NULL AND u.phone_e164 IS NOT NULL
      FOR SHARE OF p, u, viewer
    `, [propertyId, actor.id]);
    if (!target) throw new NotFoundException();
    const publicContact = contactResponse.parse({phone: target.phone, ref: target.ref});
    const {rows: [prior]} = await db.query('SELECT property_id,channel FROM contact_reveals WHERE viewer_id=$1 AND key_hash=$2',
      [actor.id, keyHash]);
    if (prior) {
      if (prior.property_id !== propertyId || prior.channel !== input.channel) {
        throw new ConflictException({code: 'IDEMPOTENCY_KEY_REUSED'});
      }
      return publicContact;
    }
    const {rows: [quota]} = await db.query(`
      SELECT count(*) FILTER (WHERE created_at >= date_trunc('day', statement_timestamp(), 'Africa/Cairo'))::int AS today,
             count(*) FILTER (WHERE created_at >= statement_timestamp() - interval '1 minute')::int AS recent
      FROM contact_reveals WHERE viewer_id=$1 AND created_at >= LEAST(
        date_trunc('day', statement_timestamp(), 'Africa/Cairo'), statement_timestamp() - interval '1 minute'
      )
    `, [actor.id]);
    if (quota.today >= 30 || quota.recent >= 5) throw new HttpException({code: 'CONTACT_REVEAL_LIMIT'}, 429);
    const {rows: [audit]} = await db.query(`
      INSERT INTO contact_reveals (property_id,viewer_id,ip_hash,key_hash,channel,created_at)
      VALUES ($1,$2,$3,$4,$5,statement_timestamp()) RETURNING id
    `, [propertyId, actor.id, ipHash, keyHash, input.channel]);
    if (target.owner_id !== actor.id) await db.query(`
      INSERT INTO lead_events(property_id,owner_id,actor_id,action_id,type) VALUES ($1,$2,$3,$4,'VIEW_PHONE')
    `, [propertyId,target.owner_id,actor.id,audit.id]);
    await db.query(`
      INSERT INTO outbox_events (event,aggregate_id,payload) VALUES ('contact.revealed',$1,$2)
    `, [propertyId, {schemaVersion: 1, revealId: audit.id, viewerId: actor.id, propertyId,
      ownerId: target.owner_id, revisionId: target.live_revision_id, channel: input.channel}]);
    return publicContact;
  });
}
