import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PostgreSqlContainer} from '@testcontainers/postgresql';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {applyConcurrentMigrations} from './concurrent.mjs';
import {seedCategories} from './seed-categories.mjs';
import {importEgyptLocations} from './import-locations.mjs';
import {curatedLocationSummary} from './curated-locations.mjs';
import {normalizeLocation} from '@makani/validation';

test('extensions migration supports a fresh database and retry', async () => {
  const container = await new PostgreSqlContainer('postgis/postgis:18-3.6').start();
  const pool = new pg.Pool({connectionString: container.getConnectionUri()});
  try {
    const db = drizzle(pool);
    await migrate(db, {migrationsFolder: './migrations'});
    await migrate(db, {migrationsFolder: './migrations'});
    await applyConcurrentMigrations(pool);
    await applyConcurrentMigrations(pool);
    const extensions = await pool.query('SELECT extname FROM pg_extension');
    for (const name of ['postgis', 'pg_trgm', 'citext', 'unaccent']) {
      assert(extensions.rows.some(row => row.extname === name), name);
    }
    const client = await pool.connect();
    try {
      await seedCategories(client);
      const initial = await client.query('SELECT * FROM categories ORDER BY id');
      await seedCategories(client);
      assert.deepEqual((await client.query('SELECT * FROM categories ORDER BY id')).rows, initial.rows);
      assert.equal(initial.rowCount, 11);
      assert.equal((await client.query('SELECT id FROM amenities')).rowCount, 9);

      // Simulate legacy pre-curation active city rows to verify explicit deactivation preserves IDs.
      await client.query("INSERT INTO governorates (id, slug, name_ar, name_en, sort_order) VALUES (3, 'alexandria', 'الأسكندرية', 'Alexandria', 3)");
      await client.query("INSERT INTO cities (id, governorate_id, slug, name_ar, name_en) VALUES (109, 3, 'smouha', 'سموحة', 'Smouha'), (124, 3, 'glim', 'جليم', 'Glim')");

      const summary = curatedLocationSummary();
      assert(summary.totalCuratedDistrictsAndCompounds >= 300 && summary.totalCuratedDistrictsAndCompounds <= 500);
      for (const region of ['greater-cairo', 'giza-october-zayed', 'alexandria', 'north-coast', 'ain-sokhna', 'hurghada']) {
        const stats = summary.byRegion[region];
        assert(stats && stats.districts + stats.compounds >= 30, `Insufficient curated coverage for ${region}`);
      }

      await importEgyptLocations(client);
      const legacy = await client.query('SELECT id, is_active FROM cities WHERE id IN (109, 124) ORDER BY id');
      assert.deepEqual(legacy.rows, [{id: 109, is_active: false}, {id: 124, is_active: false}]);

      const activeCities = await client.query('SELECT id, governorate_id, slug FROM cities WHERE is_active ORDER BY id');
      assert.equal(activeCities.rowCount, 396 - summary.reclassifiedTechLabsCities + summary.curatedCities);
      assert.equal((await client.query('SELECT id FROM governorates')).rowCount, 27);
      assert.equal((await client.query('SELECT count(*)::int AS total FROM governorates WHERE center IS NOT NULL')).rows[0].total, 27);
      assert.equal((await client.query('SELECT count(*)::int AS total FROM cities WHERE is_active AND center IS NOT NULL')).rows[0].total,
        summary.verifiedCityCoordinates);
      assert.equal((await client.query('SELECT id FROM districts')).rowCount, summary.curatedDistricts);
      assert.equal((await client.query('SELECT id FROM compounds')).rowCount, summary.curatedCompounds);
      const curatedWithCoords = await client.query(`
        SELECT (SELECT count(*)::int FROM districts WHERE center IS NOT NULL) +
               (SELECT count(*)::int FROM compounds WHERE center IS NOT NULL) AS verified,
               (SELECT count(*)::int FROM districts WHERE center IS NULL) +
               (SELECT count(*)::int FROM compounds WHERE center IS NULL) AS pending
      `);
      assert.deepEqual(curatedWithCoords.rows[0], {
        verified: summary.verifiedCuratedCoordinates,
        pending: summary.pendingCuratedCoordinates,
      });

      const aliases = await client.query('SELECT count(*)::int AS total FROM location_aliases');
      await importEgyptLocations(client);
      assert.deepEqual((await client.query('SELECT id, governorate_id, slug FROM cities WHERE is_active ORDER BY id')).rows, activeCities.rows);
      assert.deepEqual((await client.query('SELECT count(*)::int AS total FROM location_aliases')).rows, aliases.rows);

      // Every verified coordinate across all 4 tables must fall within Egypt bounds.
      const outOfBounds = await client.query(`
        SELECT 'governorate' AS kind, id FROM governorates WHERE center IS NOT NULL AND (ST_Y(center::geometry) NOT BETWEEN 22 AND 31.7 OR ST_X(center::geometry) NOT BETWEEN 24.7 AND 37)
        UNION ALL
        SELECT 'city', id FROM cities WHERE center IS NOT NULL AND (ST_Y(center::geometry) NOT BETWEEN 22 AND 31.7 OR ST_X(center::geometry) NOT BETWEEN 24.7 AND 37)
        UNION ALL
        SELECT 'district', id FROM districts WHERE center IS NOT NULL AND (ST_Y(center::geometry) NOT BETWEEN 22 AND 31.7 OR ST_X(center::geometry) NOT BETWEEN 24.7 AND 37)
        UNION ALL
        SELECT 'compound', id FROM compounds WHERE center IS NOT NULL AND (ST_Y(center::geometry) NOT BETWEEN 22 AND 31.7 OR ST_X(center::geometry) NOT BETWEEN 24.7 AND 37)
      `);
      assert.equal(outOfBounds.rowCount, 0);

      assert.equal(normalizeLocation('أَلْقَاهِرَة'), 'القاهره');
      assert.equal(normalizeLocation('٦ أكتوبر'), '6 اكتوبر');
      const near = await client.query(`
        SELECT slug FROM cities
        WHERE is_active AND ST_DWithin(center, ST_SetSRID(ST_MakePoint(31.47, 30.03), 4326)::geography, 1000)
      `);
      assert.deepEqual(near.rows, [{slug: 'new-cairo'}]);
      const district = await client.query(`
        SELECT d.slug FROM districts d JOIN cities c ON c.id = d.city_id
        WHERE c.slug = 'new-cairo' AND ST_DWithin(d.center, c.center, 10000)
      `);
      assert.deepEqual(district.rows, [{slug: 'fifth-settlement'}]);
      const alexNear = await client.query(`
        SELECT d.slug FROM districts d JOIN cities c ON c.id = d.city_id
        WHERE c.slug = 'alexandria-city' AND d.slug = 'san-stefano' AND ST_DWithin(d.center, c.center, 15000)
      `);
      assert.deepEqual(alexNear.rows, [{slug: 'san-stefano'}]);
      const hurghadaNear = await client.query(`
        SELECT p.slug FROM compounds p JOIN cities c ON c.id = p.city_id
        WHERE c.slug = 'hurghada' AND p.slug = 'sahl-hasheesh' AND ST_DWithin(p.center, c.center, 35000)
      `);
      assert.deepEqual(hurghadaNear.rows, [{slug: 'sahl-hasheesh'}]);

      // Verify same-entity aliases never mix with containment hierarchy.
      const fifthAliases = await client.query("SELECT city_id, district_id FROM location_aliases WHERE alias_normalized = 'fifth settlement'");
      assert.deepEqual(fifthAliases.rows, [{city_id: null, district_id: 1001}]);
      const newCairoAliases = await client.query("SELECT city_id, district_id FROM location_aliases WHERE alias_normalized = 'new cairo'");
      assert.deepEqual(newCairoAliases.rows, [{city_id: 17, district_id: null}]);

      // Admin edits survive re-import (including audited center removal).
      await client.query("UPDATE districts SET name_en = 'Curator name', is_active = false WHERE id = 1002");
      await client.query("UPDATE districts SET center = NULL WHERE id = 1003");
      await client.query("INSERT INTO audit_logs (event, resource_id) VALUES ('reference.location_curated', md5('location:district:1003')::uuid)");
      await importEgyptLocations(client);
      assert.deepEqual((await client.query('SELECT name_en, is_active FROM districts WHERE id = 1002')).rows,
        [{name_en: 'Curator name', is_active: false}]);
      assert.deepEqual((await client.query('SELECT center FROM districts WHERE id = 1003')).rows, [{center: null}]);

      await assert.rejects(client.query(`
        INSERT INTO compounds (id, city_id, district_id, slug, name_ar, name_en)
        VALUES (9999, 17, 1003, 'invalid-parent', 'اختبار', 'Fixture')
      `), {code: '23503'});
    } finally {
      client.release();
    }
    const account = await pool.query("INSERT INTO users (email, full_name) VALUES ('phase-one@example.test', 'Phase One') RETURNING id, role, token_version");
    const {id, role, token_version: tokenVersion} = account.rows[0];
    assert.equal(role, 'SEEKER');
    assert.equal(tokenVersion, 0);
    await assert.rejects(pool.query("INSERT INTO users (email, full_name) VALUES ('PHASE-ONE@example.test', 'Duplicate')"), {code: '23505'});
    await assert.rejects(pool.query("UPDATE users SET phone_e164 = 'invalid' WHERE id = $1", [id]), {code: '23514'});
    const session = await pool.query(`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, platform, expires_at)
      VALUES ($1, uuidv7(), 'test-hash-1', 'WEB', now() + interval '30 days') RETURNING family_id
    `, [id]);
    await assert.rejects(pool.query(`
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, platform, expires_at)
      VALUES ($1, $2, 'test-hash-2', 'WEB', now() + interval '30 days')
    `, [id, session.rows[0].family_id]), {code: '23505'});

    // Verify F-08/F-21/F-22/F-33/F-35: concurrent indexes, Egypt bounds CHECK, and confirmed viewing deletion.
    const idxCheck = await pool.query(`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = ANY($1::text[])
    `, [['feature_placements_single_active_idx', 'outbox_events_event_pending_idx', 'outbox_events_aggregate_event_idx',
      'location_aliases_governorate_id_idx', 'location_aliases_city_id_idx', 'districts_boundary_gist_idx']]);
    assert.equal(idxCheck.rowCount, 6);

    await assert.rejects(pool.query(`
      INSERT INTO governorates (id, slug, name_ar, name_en, sort_order, center)
      VALUES (99, 'outside-egypt', 'خارج مصر', 'Outside Egypt', 99, ST_SetSRID(ST_MakePoint(0, 0), 4326)::geography)
    `), {code: '23514'});

    const prop = await pool.query("INSERT INTO properties (owner_id, category_id, purpose) VALUES ($1, 1, 'SALE') RETURNING id", [id]);
    const rev = await pool.query("INSERT INTO property_revisions (property_id, price_egp) VALUES ($1, 1000000) RETURNING id", [prop.rows[0].id]);
    await assert.rejects(pool.query('INSERT INTO property_revisions (property_id, price_egp) VALUES ($1, -5)', [prop.rows[0].id]), {code: '23514'});
    const vr = await pool.query(`
      INSERT INTO viewing_requests (property_id, revision_id, seeker_id, owner_id, key_hash, request_hash, proposer_id)
      VALUES ($1, $2, $3, $3, 'k1', 'r1', $3) RETURNING id
    `, [prop.rows[0].id, rev.rows[0].id, id]);
    const slot = await pool.query(`
      INSERT INTO viewing_slots (request_id, starts_at, proposed_by, round)
      VALUES ($1, now() + interval '1 day', $2, 1) RETURNING id
    `, [vr.rows[0].id, id]);
    await pool.query("UPDATE viewing_requests SET status = 'CONFIRMED', confirmed_slot_id = $2 WHERE id = $1", [vr.rows[0].id, slot.rows[0].id]);
    await pool.query("INSERT INTO viewing_events (request_id, actor_id, action, version, slot_id) VALUES ($1, $2, 'CONFIRMED', 1, $3)",
      [vr.rows[0].id, id, slot.rows[0].id]);
    // Deleting a confirmed viewing request must succeed without circular FK 23503 violation.
    await pool.query('DELETE FROM viewing_requests WHERE id = $1', [vr.rows[0].id]);
    assert.equal((await pool.query('SELECT id FROM viewing_requests WHERE id = $1', [vr.rows[0].id])).rowCount, 0);
  } finally {
    await pool.end();
    await container.stop();
  }
});
