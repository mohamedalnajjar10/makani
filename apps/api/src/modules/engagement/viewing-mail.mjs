import messages from '@makani/i18n/viewings.json' with {type:'json'};
import {transaction} from '../properties/index.mjs';

/** @param {ReturnType<typeof import('./mailpit.mjs').mailpitTransport>} transport @param {string} origin @param {string} [requestId] */
export function deliverViewingNotice(transport,origin,requestId) {
  return transaction(async db => {
    const {rows:[row]} = await db.query(`SELECT o.id, v.seeker_id, v.owner_id, event.action, p.ref,
      recipient.email, recipient.preferred_locale, recipient.status, recipient.deleted_at, selected.starts_at,
      recipient.id AS recipient_id
      FROM outbox_events o
      LEFT JOIN viewing_events event ON event.id=o.id
      LEFT JOIN viewing_requests v ON v.id=event.request_id
      LEFT JOIN properties p ON p.id=v.property_id
      LEFT JOIN viewing_slots selected ON selected.id=event.slot_id
      LEFT JOIN users recipient ON recipient.id=CASE WHEN event.actor_id=v.seeker_id THEN v.owner_id ELSE v.seeker_id END
      WHERE o.event='viewing.changed' AND o.processed_at IS NULL AND ($1::uuid IS NULL OR o.aggregate_id=$1)
      ORDER BY o.created_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED`,[requestId??null]);
    if (!row) return false;
    if (row.email && row.status==='ACTIVE' && !row.deleted_at && !await transport.find(row.id)) {
      const locale = row.preferred_locale==='en'?'en':'ar';
      const copy = messages[locale];
      const action = /** @type {keyof typeof copy.actions} */ (row.action);
      const direction = row.recipient_id===row.owner_id ? 'lister/leads' : 'viewings';
      const link = new URL('/'+locale+'/'+direction, origin).href;
      const time = row.starts_at ? new Intl.DateTimeFormat(locale,{timeZone:'Africa/Cairo',dateStyle:'long',timeStyle:'short'}).format(row.starts_at) : '';
      await transport.send(row.id,{to:row.email,subject:`${copy.actions[action]} · ${row.ref}`,
        text:[copy.actions[action],time,copy.timezone,link].filter(Boolean).join('\n')});
    }
    await db.query('UPDATE outbox_events SET processed_at=now() WHERE id=$1',[row.id]);
    return true;
  });
}
