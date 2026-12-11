import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import pg from 'pg';

const args = new Map(
  process.argv.slice(2).map(arg => {
    const [k, v] = arg.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);

const container = args.get('container') || process.env.P5_PG_CONTAINER || 'makani-p5-postgis-1';
const pgUser = args.get('user') || process.env.P5_PG_USER || 'makani_p5';
const pgPassword = args.get('password') || process.env.P5_PG_PASSWORD || 'makani_p5_dev';
const sourceDb = args.get('source-db') || process.env.P5_PG_DB || 'makani_p5_dev';
const pgHost = args.get('host') || process.env.P5_PG_HOST || '127.0.0.1';
const pgPort = Number(args.get('port') || process.env.P5_PG_PORT || '25432');
const keepRestored = args.get('keep') === 'true';

const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const targetDb = `makani_p5_restore_drill_${stamp}`;
const dumpPathInContainer = `/tmp/makani_p5_drill_${stamp}.dump`;

/** @param {string[]} dockerArgs */
function dockerExec(dockerArgs) {
  return execFileSync('docker', ['exec', '-e', `PGPASSWORD=${pgPassword}`, container, ...dockerArgs], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** @param {string} database */
function createPool(database) {
  return new pg.Pool({
    host: pgHost,
    port: pgPort,
    user: pgUser,
    password: pgPassword,
    database,
  });
}

/** @param {pg.Pool} pool */
async function collectSnapshot(pool) {
  const {rows: tables} = await pool.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT IN ('spatial_ref_sys')
    ORDER BY tablename
  `);

  /** @type {Record<string, number>} */
  const counts = {};
  for (const {tablename} of tables) {
    const safeIdent = `"${tablename.replace(/"/g, '""')}"`;
    const {rows: [r]} = await pool.query(`SELECT count(*)::int AS total FROM public.${safeIdent}`);
    counts[tablename] = r.total;
  }

  const {rows: [postgis]} = await pool.query('SELECT postgis_lib_version() AS version');
  const {rows: [spatialCheck]} = await pool.query(`
    SELECT slug, ST_AsText(center) AS wkt
    FROM governorates
    WHERE center IS NOT NULL
    ORDER BY id
    LIMIT 1
  `);
  const {rows: sentinelRows} = await pool.query(`
    SELECT id, email, full_name, role, status
    FROM users
    WHERE email LIKE 'drill-sentinel-%@example.test'
    ORDER BY id
  `);
  const {rows: propRows} = await pool.query(`
    SELECT id, ref, purpose, status, version
    FROM properties
    ORDER BY id
  `);

  const digest = createHash('sha256')
    .update(JSON.stringify({counts, spatialCheck, sentinelRows, propRows}))
    .digest('hex');

  return {
    tableCount: tables.length,
    counts,
    postgisVersion: postgis.version,
    spatialCheck,
    sentinelCount: sentinelRows.length,
    propertyCount: propRows.length,
    digest,
  };
}

const sourcePool = createPool(sourceDb);
const adminPool = createPool('postgres');
/** @type {pg.Pool | null} */
let targetPool = null;
const sentinelEmail = `drill-sentinel-${randomUUID()}@example.test`;
/** @type {string | null} */
let sentinelUserId = null;
/** @type {string | null} */
let sentinelPropId = null;
/** @type {string | null} */
let sentinelPlanId = null;
/** @type {string | null} */
let sentinelCompoundLeadId = null;

try {
  // 1. Insert synthetic sentinel rows across Phase 1-4 tables to guarantee non-trivial verification
  const {rows: [user]} = await sourcePool.query(`
    INSERT INTO users (email, full_name, role, status, phone_e164, phone_verified_at)
    VALUES ($1, 'Phase 5 Backup Sentinel', 'LISTER', 'ACTIVE', '+201099887766', now())
    RETURNING id
  `, [sentinelEmail]);
  sentinelUserId = user.id;
  await sourcePool.query(
    "INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'phase5.backup_drill.sentinel', $1::uuid)",
    [sentinelUserId],
  );

  const {rows: [prop]} = await sourcePool.query(
    "INSERT INTO properties (owner_id, category_id, purpose) VALUES ($1, 1, 'SALE') RETURNING id",
    [sentinelUserId],
  );
  sentinelPropId = prop.id;
  const {rows: [rev]} = await sourcePool.query(`
    INSERT INTO property_revisions (property_id, state, content, public_location, price_egp)
    VALUES ($1, 'APPROVED', '{"title":"Backup Drill Listing"}'::jsonb, '{"precision":"AREA_ONLY","areaIds":[1,17],"point":null}'::jsonb, 2000000)
    RETURNING id
  `, [sentinelPropId]);
  await sourcePool.query(
    "UPDATE properties SET status='PUBLISHED', live_revision_id=$2, expires_at=now()+interval '7 days' WHERE id=$1",
    [sentinelPropId, rev.id],
  );

  // Seed Phase 4 tables if present (saved_searches, favorites, viewing_requests, reports, plans, plan_requests, compound_leads)
  const {rows: p4Check} = await sourcePool.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename IN ('saved_searches','favorites','viewing_requests','reports','plans','plan_requests','compound_leads')
  `);
  const p4Tables = new Set(p4Check.map(r => r.tablename));
  if (p4Tables.has('favorites')) {
    await sourcePool.query('INSERT INTO favorites (user_id, property_id) VALUES ($1, $2)', [sentinelUserId, sentinelPropId]);
  }
  if (p4Tables.has('saved_searches')) {
    await sourcePool.query(`
      INSERT INTO saved_searches (user_id, name, filters, filters_hash, locale, frequency)
      VALUES ($1, 'Backup Drill Search', '{"purpose":"SALE"}'::jsonb, $2, 'ar', 'INSTANT')
    `, [sentinelUserId, randomUUID()]);
  }
  if (p4Tables.has('viewing_requests')) {
    await sourcePool.query(`
      INSERT INTO viewing_requests (property_id, revision_id, seeker_id, owner_id, contact_phone, key_hash, request_hash, proposer_id)
      VALUES ($1, $2, $3, $3, '+201099887766', $4, $4, $3)
    `, [sentinelPropId, rev.id, sentinelUserId, randomUUID()]);
  }
  if (p4Tables.has('reports')) {
    await sourcePool.query(`
      INSERT INTO reports (property_id, reporter_id, reason, details)
      VALUES ($1, $2, 'OTHER', 'Backup drill sentinel report')
    `, [sentinelPropId, sentinelUserId]);
  }
  if (p4Tables.has('plans') && p4Tables.has('plan_requests')) {
    const {rows: [plan]} = await sourcePool.query(`
      INSERT INTO plans (code, name_ar, name_en, display_price_egp, duration_days, listing_slots, feature_days, refresh_credits)
      VALUES ($1, 'باقة اختبار', 'Drill Plan', 500, 30, 5, 5, 5)
      RETURNING id
    `, [`DRILL_${stamp.slice(-6)}`]);
    sentinelPlanId = plan.id;
    await sourcePool.query(`
      INSERT INTO plan_requests (user_id, plan_id, property_id, phone, key_hash, request_hash)
      VALUES ($1, $2, $3, '+201099887766', $4, $4)
    `, [sentinelUserId, sentinelPlanId, sentinelPropId, randomUUID()]);
  }
  if (p4Tables.has('compound_leads')) {
    const {rows: [comp]} = await sourcePool.query('SELECT id FROM compounds WHERE is_active LIMIT 1');
    if (comp) {
      const {rows: [lead]} = await sourcePool.query(`
        INSERT INTO compound_leads (compound_id, full_name, phone, unit_type, purpose, key_hash, request_hash)
        VALUES ($1, 'Drill Lead', '+201099887766', 'Apartment', 'SALE', $2, $2)
        RETURNING id
      `, [comp.id, randomUUID()]);
      sentinelCompoundLeadId = lead.id;
    }
  }

  // 2. Capture pre-backup state snapshot
  const preSnapshot = await collectSnapshot(sourcePool);
  assert(preSnapshot.tableCount > 0, 'Expected migrated application tables before backup');
  assert(preSnapshot.counts.governorates >= 27, 'Expected seeded Egyptian governorates');
  assert(preSnapshot.counts.categories >= 11, 'Expected seeded property categories');

  // 3. Run real pg_dump (custom compressed format)
  const backupStart = performance.now();
  dockerExec([
    'pg_dump',
    '-U', pgUser,
    '-d', sourceDb,
    '--format=custom',
    '--compress=6',
    '--no-owner',
    '--file', dumpPathInContainer,
  ]);
  const backupMs = Math.round(performance.now() - backupStart);
  const dumpSizeBytes = Number(dockerExec(['stat', '-c', '%s', dumpPathInContainer]));
  assert(dumpSizeBytes > 1024, 'Expected non-empty pg_dump archive');

  // 4. Create completely isolated target database & restore via pg_restore
  const restoreStart = performance.now();
  await adminPool.query(`CREATE DATABASE "${targetDb}" OWNER "${pgUser}"`);
  dockerExec([
    'pg_restore',
    '-U', pgUser,
    '-d', targetDb,
    '--no-owner',
    '--role', pgUser,
    '--exit-on-error',
    dumpPathInContainer,
  ]);
  const restoreMs = Math.round(performance.now() - restoreStart);

  // 5. Verify restored database integrity against source snapshot
  const verifyStart = performance.now();
  targetPool = createPool(targetDb);
  const postSnapshot = await collectSnapshot(targetPool);
  const verifyMs = Math.round(performance.now() - verifyStart);

  assert.equal(postSnapshot.tableCount, preSnapshot.tableCount, 'Restored table count mismatch');
  assert.deepEqual(postSnapshot.counts, preSnapshot.counts, 'Restored row counts mismatch');
  assert.deepEqual(postSnapshot.spatialCheck, preSnapshot.spatialCheck, 'Restored PostGIS spatial check mismatch');
  assert.equal(postSnapshot.digest, preSnapshot.digest, 'Restored data checksum mismatch');

  const totalRtoMs = restoreMs + verifyMs;
  assert(totalRtoMs < 2 * 60 * 60 * 1000, 'RTO exceeded 2-hour NFR-05 threshold');

  const report = {
    executedAt: new Date().toISOString(),
    container,
    sourceDb,
    targetDb,
    postgisVersion: postSnapshot.postgisVersion,
    tableCount: postSnapshot.tableCount,
    totalRowsVerified: Object.values(postSnapshot.counts).reduce((a, b) => a + b, 0),
    tableCounts: postSnapshot.counts,
    spatialCheck: postSnapshot.spatialCheck,
    integrityDigestSha256: postSnapshot.digest,
    dumpSizeBytes,
    timingsMs: {backupMs, restoreMs, verifyMs, totalRtoMs},
    rtoThresholdMs: 7200000,
    verdict: 'PASS',
  };
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (targetPool) await targetPool.end().catch(() => {});
  if (!keepRestored) {
    await adminPool.query(`DROP DATABASE IF EXISTS "${targetDb}" WITH (FORCE)`).catch(() => {});
  }
  try {
    dockerExec(['rm', '-f', dumpPathInContainer]);
  } catch { /* ignore cleanup error */ }
  if (sentinelCompoundLeadId) {
    await sourcePool.query('DELETE FROM compound_leads WHERE id = $1', [sentinelCompoundLeadId]).catch(() => {});
  }
  if (sentinelPropId) {
    await sourcePool.query('DELETE FROM plan_requests WHERE property_id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('DELETE FROM viewing_requests WHERE property_id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('DELETE FROM reports WHERE property_id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('DELETE FROM favorites WHERE property_id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('UPDATE properties SET live_revision_id = NULL, editor_id = NULL WHERE id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('DELETE FROM property_revisions WHERE property_id = $1', [sentinelPropId]).catch(() => {});
    await sourcePool.query('DELETE FROM properties WHERE id = $1', [sentinelPropId]).catch(() => {});
  }
  if (sentinelPlanId) {
    await sourcePool.query('DELETE FROM plans WHERE id = $1', [sentinelPlanId]).catch(() => {});
  }
  if (sentinelUserId) {
    await sourcePool.query('DELETE FROM saved_searches WHERE user_id = $1', [sentinelUserId]).catch(() => {});
    await sourcePool.query('DELETE FROM audit_logs WHERE actor_id = $1', [sentinelUserId]).catch(() => {});
    await sourcePool.query('DELETE FROM users WHERE id = $1', [sentinelUserId]).catch(() => {});
  }
  await sourcePool.end().catch(() => {});
  await adminPool.end().catch(() => {});
}
