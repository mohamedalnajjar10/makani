import {expirePlans,runCommerceScheduler,SponsorMetrics} from './modules/commerce/index.mjs';
import {propertyPool,transaction} from './modules/properties/index.mjs';

const sponsors=new SponsorMetrics();
async function reconcileBalances() {
  await transaction(async db=>{
    await db.query(`SELECT id FROM users WHERE EXISTS (
      SELECT 1 FROM entitlement_ledger entry WHERE entry.user_id=users.id
    ) ORDER BY id FOR UPDATE`);
    await db.query(`INSERT INTO user_entitlements(user_id,credit_type,balance)
      SELECT user_id,credit_type,sum(delta)::int FROM entitlement_ledger GROUP BY user_id,credit_type
      ON CONFLICT(user_id,credit_type) DO UPDATE SET balance=EXCLUDED.balance,updated_at=now()
      WHERE user_entitlements.balance<>EXCLUDED.balance`);
  });
}

async function expireCommerce() {
  while(await expirePlans()) {
    // Each item is isolated in its own transaction.
  }
  await sponsors.flush();
}

try {
  if(process.argv.includes('--watch')) await runCommerceScheduler(expireCommerce,reconcileBalances);
  else {
    await expireCommerce();
    await reconcileBalances();
  }
} finally {
  sponsors.onModuleDestroy();
  await propertyPool.end();
}
