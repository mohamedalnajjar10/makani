import copy from '@makani/i18n/reporting.json' with {type:'json'};
import {deliverNotice} from './notice.mjs';

/** @param {ReturnType<typeof import('./mailpit.mjs').mailpitTransport>} transport @param {string} origin */
export function deliverReportWarning(transport,origin) {
  return deliverNotice(async db=>{
    const {rows:[row]}=await db.query(`
      SELECT o.id,p.ref,u.email,u.preferred_locale,u.status,u.deleted_at FROM outbox_events o
      LEFT JOIN properties p ON p.id=o.aggregate_id
      LEFT JOIN users u ON u.id=p.owner_id
      WHERE o.event='report.publisher_warned' AND o.processed_at IS NULL AND (o.mail_available_at IS NULL OR o.mail_available_at<=now())
      ORDER BY o.created_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
    `);
    return row;
  },async row=>{
    if(row.email && row.status==='ACTIVE' && !row.deleted_at && !await transport.find(row.id)) {
      const locale=row.preferred_locale==='en'?'en':'ar';
      const labels=copy[locale];
      const link=new URL('/'+locale+'/property/'+encodeURIComponent(row.ref),origin).href;
      await transport.send(row.id,{to:row.email,subject:labels.warningTitle,text:labels.warningText+'\n'+link});
    }
  });
}
