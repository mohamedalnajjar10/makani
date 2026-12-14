import {sharedPool as propertyPool, transaction} from '../../database.mjs';

/**
 * @param {(db:import('pg').PoolClient)=>Promise<import('pg').QueryResultRow|undefined>} select
 * @param {(row:import('pg').QueryResultRow)=>Promise<void>} send
 */
export async function deliverNotice(select,send) {
  const claim=await transaction(async db=>{
    const row=await select(db);
    if(!row) return null;
    const {rows:[lease]}=await db.query(`
      UPDATE outbox_events SET mail_lease=uuidv7(),mail_attempts=mail_attempts+1,
        mail_available_at=now()+interval '60 seconds' WHERE id=$1 RETURNING mail_lease
    `,[row.id]);
    return {row,token:lease.mail_lease};
  });
  if(!claim) return false;
  const params=[claim.row.id,claim.token];
  try { await send(claim.row); }
  catch(error) {
    const MAX_ATTEMPTS = 5;
    await propertyPool.query(`UPDATE outbox_events SET mail_lease=NULL,
      processed_at = CASE WHEN mail_attempts >= $3 THEN now() ELSE processed_at END,
      mail_available_at=now()+make_interval(secs=>power(2,least(mail_attempts,12)))
      WHERE id=$1 AND mail_lease=$2`,[...params, MAX_ATTEMPTS]);
    throw error;
  }
  await propertyPool.query('UPDATE outbox_events SET processed_at=now(), mail_lease=NULL WHERE id=$1 AND mail_lease=$2',params);
  return true;
}
