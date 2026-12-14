import {lockActiveUser} from '../identity/index.mjs';
import {createHash, createHmac} from 'node:crypto';
import {ForbiddenError, subject} from '@casl/ability';
import {BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException} from '@nestjs/common';
import {viewingDetail, viewingPage, viewingSummary} from '@makani/validation';
import {defineAbilityFor} from '../identity/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';
import {publicPropertyEligibility} from '../properties/index.mjs';

/** @typedef {{id: string, role: string}} Actor */
/** @typedef {import('pg').PoolClient} Client */
/** @typedef {import('pg').QueryResultRow} Row */
/** @typedef {import('zod').infer<typeof import('@makani/validation').viewingCreate>} Create */
/** @typedef {({kind:'propose'} & import('zod').infer<typeof import('@makani/validation').viewingPropose>) |
 * ({kind:'confirm'} & import('zod').infer<typeof import('@makani/validation').viewingConfirm>) |
 * ({kind:'cancel'} & import('zod').infer<typeof import('@makani/validation').viewingCancel>) |
 * ({kind:'decline'} & import('zod').infer<typeof import('@makani/validation').viewingDecline>)} Change */

const join = `FROM viewing_requests v JOIN properties p ON p.id=v.property_id
  LEFT JOIN viewing_slots selected ON selected.id=v.confirmed_slot_id`;
const fields = 'v.*, p.ref, selected.starts_at AS confirmed_starts_at';
const visibility = '(v.seeker_id=$2 OR v.owner_id=$2)';
const open = ['REQUESTED', 'ALTERNATIVE_PROPOSED', 'CONFIRMED'];
const iso = (/** @type {Date | null} */ value) => value?.toISOString() ?? null;

/** @param {Actor} actor @param {string} action @param {Row} row */
function authorize(actor, action, row) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan(action, subject('ViewingRequest', {
    seekerId: row.seeker_id, ownerId: row.owner_id,
  }));
}

/** @param {Row} row @param {string} viewerId */
function summary(row, viewerId) {
  return viewingSummary.parse({
    id: row.id, ref: row.ref, status: row.status, version: row.version, round: row.round,
    displayTimezone: 'Africa/Cairo', participant: viewerId === row.seeker_id ? 'SEEKER' : 'LISTER',
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), confirmedSlotId: row.confirmed_slot_id,
    confirmedBy: row.confirmed_by, confirmedAt: iso(row.confirmed_at), confirmedStartsAt: iso(row.confirmed_starts_at),
    cancelledBy: row.cancelled_by, cancelReason: row.cancel_reason,
  });
}

/** @param {Client | typeof propertyPool} db @param {Actor} actor @param {string} id @param {boolean} [lock] */
async function readRow(db, actor, id, lock = false) {
  const {rows: [row]} = await db.query(`SELECT ${fields} ${join} WHERE v.id=$1 AND ${visibility}${lock ? ' FOR UPDATE OF v' : ''}`, [id, actor.id]);
  if (!row) throw new NotFoundException();
  authorize(actor, 'read', row);
  return row;
}

/** @param {Client | typeof propertyPool} db @param {string} actorId @param {Row} row */
async function detail(db, actorId, row) {
  const {rows: slots} = await db.query(`SELECT id, starts_at, round, proposed_by FROM viewing_slots
    WHERE request_id=$1 ORDER BY round, starts_at, id`, [row.id]);
  const {rows: events} = await db.query(`SELECT id, actor_id, action, created_at, slot_id FROM viewing_events
    WHERE request_id=$1 ORDER BY version`, [row.id]);
  return viewingDetail.parse({
    ...summary(row, actorId), contactPhone: row.contact_phone, message: row.message,
    proposerId: row.proposer_id, canRespond: row.proposer_id !== actorId && ['REQUESTED', 'ALTERNATIVE_PROPOSED'].includes(row.status),
    slots: slots.map(slot => ({id:slot.id, startsAt:iso(slot.starts_at), round:slot.round, proposedBy:slot.proposed_by})),
    events: events.map(event => ({id:event.id, actorId:event.actor_id, action:event.action, createdAt:iso(event.created_at),
      slotId:event.slot_id, actor:event.actor_id===row.seeker_id?'SEEKER':'LISTER'})),
  });
}

/** @param {Client} db @param {Row} row @param {string} actorId @param {string[]} times */
async function addSlots(db, row, actorId, times) {
  if (times.some(time => Date.parse(time) <= Date.now())) throw new BadRequestException({code:'VIEWING_SLOT_PAST'});
  await db.query(`INSERT INTO viewing_slots (request_id, starts_at, proposed_by, round)
    SELECT $1,slot,$2,$3 FROM unnest($4::timestamptz[]) AS slot`, [row.id, actorId, row.round, times]);
}

/** @param {Client} db @param {Row} row @param {string} actorId @param {string} action @param {string | null} [slotId] */
async function event(db, row, actorId, action, slotId = null) {
  const {rows: [entry]} = await db.query(`
    INSERT INTO viewing_events (request_id,actor_id,action,version,slot_id) VALUES ($1,$2,$3,$4,$5) RETURNING id
  `, [row.id, actorId, action, row.version, slotId]);
  if (action==='REQUESTED') await db.query(`INSERT INTO lead_events(property_id,owner_id,actor_id,action_id,type)
    VALUES ($1,$2,$3,$4,'VIEWING_REQUEST')`,[row.property_id,row.owner_id,actorId,entry.id]);
  await db.query("INSERT INTO outbox_events (id,event,aggregate_id,payload) VALUES ($1,'viewing.changed',$2,$3)",
    [entry.id, row.id, {schemaVersion:1, requestId:row.id, actorId, action, version:row.version,
      recipientId: actorId === row.seeker_id ? row.owner_id : row.seeker_id, slotId}]);
}

/** @param {Actor} actor @param {string} propertyId @param {Create} input @param {string} key */
export function createViewing(actor, propertyId, input, key) {
  authorize(actor,'create',{seeker_id:actor.id});
  const secret = process.env.AUTH_SIGNING_KEY;
  if (!secret) throw new ServiceUnavailableException();
  const hash = createHash('sha256').update(key).digest('hex');
  const requestHash = createHmac('sha256',secret).update(JSON.stringify([propertyId,input])).digest('hex');
  return transaction(async db => {
    await lockActiveUser(db,actor.id);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['viewing:'+actor.id+':'+hash]);
    const {rows:[existing]} = await db.query('SELECT id,request_hash FROM viewing_requests WHERE seeker_id=$1 AND key_hash=$2',[actor.id,hash]);
    if (existing) {
      if (existing.request_hash !== requestHash) throw new ConflictException({code:'IDEMPOTENCY_KEY_REUSED'});
      return detail(db,actor.id,await readRow(db,actor,existing.id));
    }
    const {rows:[openCount]} = await db.query(`
      SELECT count(*)::int AS total FROM viewing_requests
      WHERE seeker_id = $1 AND status IN ('REQUESTED','ALTERNATIVE_PROPOSED','CONFIRMED')
    `, [actor.id]);
    if (openCount.total >= 20) throw new ConflictException({code:'VIEWING_LIMIT'});
    const {rows:[property]} = await db.query(`SELECT p.owner_id,p.live_revision_id FROM properties p
      JOIN users u ON u.id=p.owner_id JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id
      WHERE p.id=$1 AND p.owner_id<>$2 AND ${publicPropertyEligibility} FOR SHARE OF p,u`,[propertyId,actor.id]);
    if (!property) throw new NotFoundException();
    const {rows:[row]} = await db.query(`INSERT INTO viewing_requests
      (property_id,revision_id,seeker_id,owner_id,contact_phone,message,key_hash,request_hash,proposer_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$3) RETURNING *`,
    [propertyId,property.live_revision_id,actor.id,property.owner_id,input.contactPhone,input.message??null,hash,requestHash]);
    await addSlots(db,row,actor.id,input.slots);
    await event(db,row,actor.id,'REQUESTED');
    return detail(db,actor.id,await readRow(db,actor,row.id));
  });
}

/** @param {Actor} actor @param {string} id */
export function getViewing(actor,id) {
  return transaction(async db => detail(db,actor.id,await readRow(db,actor,id,false)));
}

/** @param {Actor} actor @param {'seeker' | 'owner'} scope @param {string | undefined} cursor */
export async function listViewings(actor,scope,cursor) {
  const owner = scope === 'owner';
  if (owner && actor.role !== 'LISTER') throw new ForbiddenException();
  authorize(actor,'read',owner ? {owner_id:actor.id} : {seeker_id:actor.id});
  const {rows} = await propertyPool.query(`SELECT ${fields} ${join}
    WHERE v.${owner?'owner_id':'seeker_id'}=$1 AND ($2::uuid IS NULL OR v.id<$2) ORDER BY v.id DESC LIMIT 21`,[actor.id,cursor??null]);
  const items = rows.slice(0,20).map(row=>summary(row,actor.id));
  return viewingPage.parse({items,next:rows.length>20?items.at(-1)?.id:null});
}

/** @param {Actor} actor @param {string} id @param {Change} input */
export function changeViewing(actor,id,input) {
  return transaction(async db => {
    const row = await readRow(db,actor,id,true);
    authorize(actor,'update',row);
    if (row.version!==input.version || !open.includes(row.status)) throw new ConflictException({code:'VIEWING_STATE_CONFLICT'});
    const reply = row.status!=='CONFIRMED' && row.proposer_id!==actor.id;
    let action;
    let selected = null;
    switch (input.kind) {
      case 'confirm': {
        if (!reply) throw new ConflictException({code:'VIEWING_STATE_CONFLICT'});
        const {rows:[slot]} = await db.query(`SELECT id FROM viewing_slots
          WHERE request_id=$1 AND id=$2 AND round=$3 AND starts_at>statement_timestamp()`,[row.id,input.slotId,row.round]);
        if (!slot) throw new NotFoundException();
        selected=slot.id;
        await db.query(`UPDATE viewing_requests SET status='CONFIRMED', confirmed_slot_id=$2,
          confirmed_by=$3,confirmed_at=now() WHERE id=$1`,[id,selected,actor.id]);
        action='CONFIRMED';
        break;
      }
      case 'propose':
        if ((!reply && row.status!=='CONFIRMED') || row.round>=3) throw new ConflictException({code:'VIEWING_STATE_CONFLICT'});
        await db.query(`UPDATE viewing_requests SET status='ALTERNATIVE_PROPOSED',round=round+1,proposer_id=$2,
          confirmed_slot_id=NULL,confirmed_at=NULL,confirmed_by=NULL WHERE id=$1`,[id,actor.id]);
        await addSlots(db,{...row,round:row.round+1},actor.id,input.slots);
        action=row.status==='CONFIRMED'?'RESCHEDULED':'PROPOSED';
        break;
      case 'cancel':
        await db.query("UPDATE viewing_requests SET status='CANCELLED',cancelled_by=$2,cancel_reason=$3 WHERE id=$1",[id,actor.id,input.reason]);
        action='CANCELLED';
        break;
      case 'decline':
        if (!reply) throw new ConflictException({code:'VIEWING_STATE_CONFLICT'});
        await db.query("UPDATE viewing_requests SET status='DECLINED' WHERE id=$1",[id]);
        action='DECLINED';
        break;
    }
    await db.query('UPDATE viewing_requests SET version=version+1,updated_at=now() WHERE id=$1',[id]);
    await event(db,{...row,version:row.version+1},actor.id,action,selected);
    return detail(db,actor.id,await readRow(db,actor,id));
  });
}
