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

try {
  // 1. Insert a synthetic sentinel row + audit record to guarantee non-trivial user data verification
  const {rows: [user]} = await sourcePool.query(`
    INSERT INTO users (email, full_name, role, status)
    VALUES ($1, 'Phase 5 Backup Sentinel', 'SEEKER', 'ACTIVE')
    RETURNING id
  `, [sentinelEmail]);
  sentinelUserId = user.id;
  await sourcePool.query(
    "INSERT INTO audit_logs (actor_id, event, resource_id) VALUES ($1, 'phase5.backup_drill.sentinel', $1::uuid)",
    [sentinelUserId],
  );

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
  if (sentinelUserId) {
    await sourcePool.query('DELETE FROM audit_logs WHERE actor_id = $1', [sentinelUserId]).catch(() => {});
    await sourcePool.query('DELETE FROM users WHERE id = $1', [sentinelUserId]).catch(() => {});
  }
  await sourcePool.end().catch(() => {});
  await adminPool.end().catch(() => {});
}
