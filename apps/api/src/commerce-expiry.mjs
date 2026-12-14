import {pathToFileURL} from 'node:url';
import {expirePlans,runCommerceScheduler,SponsorMetrics} from './modules/commerce/index.mjs';
import {propertyPool,transaction} from './modules/properties/index.mjs';

/**
 * Batched nightly balance reconciliation: scans lister users in keyset pages of 100
 * and locks ONLY users whose cached user_entitlements balance differs from entitlement_ledger.
 */
export async function reconcileBalances(batchSize = 100) {
  /** @type {string | null} */
  let cursor = null;
  let updated = 0;
  for (;;) {
    /** @type {{rows: Array<{id: string}>}} */
    const {rows: page} = await propertyPool.query(`
      SELECT DISTINCT l.user_id AS id
      FROM entitlement_ledger l
      WHERE ($1::uuid IS NULL OR l.user_id > $1)
      ORDER BY l.user_id
      LIMIT $2
    `, [cursor, batchSize]);
    if (!page.length) break;
    const ids = page.map(row => row.id);
    cursor = ids.at(-1) ?? null;

    const {rows: drifted} = await propertyPool.query(`
      WITH computed AS (
        SELECT user_id, credit_type, sum(delta)::int AS balance
        FROM entitlement_ledger
        WHERE user_id = ANY($1::uuid[])
        GROUP BY user_id, credit_type
      )
      SELECT DISTINCT c.user_id AS id
      FROM computed c
      LEFT JOIN user_entitlements ue ON ue.user_id = c.user_id AND ue.credit_type = c.credit_type
      WHERE ue.balance IS DISTINCT FROM c.balance
      ORDER BY c.user_id
    `, [ids]);

    if (drifted.length) {
      const driftedIds = drifted.map(row => row.id);
      await transaction(async db => {
        await db.query('SELECT id FROM users WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [driftedIds]);
        const res = await db.query(`
          INSERT INTO user_entitlements(user_id, credit_type, balance)
          SELECT user_id, credit_type, sum(delta)::int
          FROM entitlement_ledger
          WHERE user_id = ANY($1::uuid[])
          GROUP BY user_id, credit_type
          ON CONFLICT(user_id, credit_type) DO UPDATE
          SET balance = EXCLUDED.balance, updated_at = now()
          WHERE user_entitlements.balance <> EXCLUDED.balance
        `, [driftedIds]);
        updated += res.rowCount ?? 0;
      });
    }
    if (page.length < batchSize) break;
  }
  return updated;
}

/** @param {SponsorMetrics} sponsors */
async function expireCommerce(sponsors) {
  while(await expirePlans()) {
    // Each item is isolated in its own transaction.
  }
  await sponsors.flush();
}

const isEntrypoint = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const sponsors = new SponsorMetrics();
  try {
    if (process.argv.includes('--watch')) {
      await runCommerceScheduler(() => expireCommerce(sponsors), async () => { await reconcileBalances(); });
    } else {
      await expireCommerce(sponsors);
      await reconcileBalances();
    }
  } finally {
    sponsors.onModuleDestroy();
    await propertyPool.end();
  }
}
