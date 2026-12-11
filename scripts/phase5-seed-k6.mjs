import {hash} from '@node-rs/argon2';
import pg from 'pg';
import {createDevBuckets} from '../apps/api/src/modules/properties/index.mjs';
import {MeilisearchClient, PropertySearchSource, buildMeilisearchDocument} from '../apps/api/src/modules/search/index.mjs';

const databaseUrl = process.env.DATABASE_URL || 'postgres://makani_p5:makani_p5_dev@127.0.0.1:25432/makani_p5_dev';
const meiliUrl = process.env.MEILISEARCH_URL || 'http://127.0.0.1:27700';
const meiliKey = process.env.MEILI_MASTER_KEY || 'makani_p5_local_only';
const indexName = process.env.MEILISEARCH_INDEX || 'properties_p5';
const listerEmail = process.env.K6_LISTER_EMAIL || 'k6-lister@example.test';
const listerPassword = process.env.K6_LISTER_PASSWORD || 'MakaniPhase5K6Password!123';

const pool = new pg.Pool({connectionString: databaseUrl});

try {
  await createDevBuckets();

  const passwordHash = await hash(listerPassword, {memoryCost: 19456, timeCost: 2, parallelism: 1});
  const {rows: [existing]} = await pool.query('SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL', [listerEmail]);

  let listerId;
  if (existing) {
    listerId = existing.id;
    await pool.query(`
      UPDATE users
      SET password_hash = $2, role = 'LISTER', status = 'ACTIVE',
          phone_e164 = COALESCE(phone_e164, '+201055551234'),
          phone_verified_at = COALESCE(phone_verified_at, now())
      WHERE id = $1
    `, [listerId, passwordHash]);
  } else {
    const {rows: [created]} = await pool.query(`
      INSERT INTO users (email, password_hash, full_name, role, status, phone_e164, phone_verified_at)
      VALUES ($1, $2, 'Phase 5 K6 Lister', 'LISTER', 'ACTIVE', '+201055551234', now())
      RETURNING id
    `, [listerEmail, passwordHash]);
    listerId = created.id;
  }

  const {rows: [loc]} = await pool.query(`
    SELECT g.id AS "govId", c.id AS "cityId", d.id AS "districtId"
    FROM districts d
    JOIN cities c ON c.id = d.city_id
    JOIN governorates g ON g.id = c.governorate_id
    WHERE d.slug = 'fifth-settlement'
    LIMIT 1
  `);

  const meili = new MeilisearchClient({url: meiliUrl, apiKey: meiliKey, indexName});
  await meili.ensureIndex(indexName);
  const source = new PropertySearchSource({mode: 'fixture', pool});
  const publishedFixtures = [...source.fixtures.values()]
    .filter(item => item.status === 'PUBLISHED')
    .map(buildMeilisearchDocument);
  await meili.addDocuments(publishedFixtures, indexName);

  console.log(JSON.stringify({
    listerId,
    listerEmail,
    location: loc,
    meilisearchIndex: indexName,
    fixtureDocsIndexed: publishedFixtures.length,
  }, null, 2));
} finally {
  await pool.end();
}
