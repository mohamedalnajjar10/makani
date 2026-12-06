import {readFile} from 'node:fs/promises';
import {normalizeLocation} from '@makani/validation';
import {
  cityCoordinates, cityExtraAliases, curatedCities, curatedCompounds, curatedDistricts,
  governorateCoordinates, reclassifiedCities,
} from './curated-locations.mjs';

/**
 * @param {'governorates' | 'cities'} table
 * @returns {Promise<Record<string, string>[]>}
 */
async function sourceRows(table) {
  const source = JSON.parse(await readFile(new URL(`./data/tech-labs/${table}.json`, import.meta.url), 'utf8'));
  const records = source.find((/** @type {{type: string, name: string}} */ item) => item.type === 'table' && item.name === table);
  if (!Array.isArray(records?.data)) throw new Error(`Missing source data for ${table}`);
  return records.data;
}

/** @param {string} name */
const slugify = name => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const citySlugs = new Map([[59, '6th-of-october'], [60, 'sheikh-zayed']]);
const reclassifiedCityIds = new Set(reclassifiedCities.map(item => item.techLabsId));

/** @param {import('pg').PoolClient} client */
export async function importEgyptLocations(client) {
  const [governorates, cities] = await Promise.all([sourceRows('governorates'), sourceRows('cities')]);
  const hasAuditLogs = Boolean((await client.query("SELECT to_regclass('public.audit_logs') AS name")).rows[0]?.name);
  const unaudited = (/** @type {string} */ kind, /** @type {string} */ table) => hasAuditLogs
    ? ` AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE event = 'reference.location_curated' AND resource_id = md5('location:${kind}:' || ${table}.id)::uuid)`
    : '';
  await client.query('BEGIN');
  try {
    for (const record of governorates) {
      const id = Number(record.id);
      const nameAr = record.governorate_name_ar.trim();
      const nameEn = record.governorate_name_en.trim();
      const coord = governorateCoordinates[String(id)];
      await client.query(`
        INSERT INTO governorates (id, slug, name_ar, name_en, sort_order, center)
        VALUES ($1, $2, $3, $4, $1::smallint, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography)
        ON CONFLICT (id) DO UPDATE SET center = EXCLUDED.center
        WHERE governorates.center IS NULL AND EXCLUDED.center IS NOT NULL${unaudited('governorate', 'governorates')}
      `, [id, slugify(nameEn) || `governorate-${id}`, nameAr, nameEn, coord?.longitude ?? null, coord?.latitude ?? null]);
      await addAliases(client, 'governorate', id, nameAr, nameEn);
    }
    const slugs = new Set();
    for (const record of cities) {
      const id = Number(record.id);
      if (reclassifiedCityIds.has(id)) continue;
      const governorateId = Number(record.governorate_id);
      const nameAr = record.city_name_ar.trim();
      const nameEn = record.city_name_en.trim();
      const base = citySlugs.get(id) ?? (slugify(nameEn) || `city-${id}`);
      const slug = slugs.has(`${governorateId}/${base}`) ? `${base}-${id}` : base;
      slugs.add(`${governorateId}/${slug}`);
      const coord = cityCoordinates[String(id)];
      await client.query(`
        INSERT INTO cities (id, governorate_id, slug, name_ar, name_en, center)
        VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
        ON CONFLICT (id) DO UPDATE SET center = EXCLUDED.center
        WHERE cities.center IS NULL AND EXCLUDED.center IS NOT NULL${unaudited('city', 'cities')}
      `, [id, governorateId, slug, nameAr, nameEn, coord?.longitude ?? null, coord?.latitude ?? null]);
      await addAliases(client, 'city', id, nameAr, nameEn);
      await addExtraAliases(client, 'city', id, cityExtraAliases[String(id)]);
    }
    await importCurated(client, unaudited);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/**
 * @param {import('pg').PoolClient} client
 * @param {'governorate' | 'city' | 'district' | 'compound'} entity
 * @param {number} id
 * @param {string} nameAr
 * @param {string} nameEn
 */
async function addAliases(client, entity, id, nameAr, nameEn) {
  const column = `${entity}_id`;
  await client.query(`
    INSERT INTO location_aliases (${column}, alias, alias_normalized, locale, kind)
    VALUES ($1, $2, $3, 'ar', 'SPELLING'), ($1, $4, $5, 'en', 'TRANSLATION') ON CONFLICT DO NOTHING
  `, [id, nameAr, normalizeLocation(nameAr), nameEn, normalizeLocation(nameEn)]);
}

/**
 * @param {import('pg').PoolClient} client
 * @param {'city' | 'district' | 'compound'} entity
 * @param {number} id
 * @param {string[] | undefined} aliases
 */
async function addExtraAliases(client, entity, id, aliases) {
  if (!aliases?.length) return;
  const column = `${entity}_id`;
  for (const alias of aliases) {
    await client.query(`
      INSERT INTO location_aliases (${column}, alias, alias_normalized, locale, kind)
      VALUES ($1, $2, $3, $4, 'COLLOQUIAL') ON CONFLICT DO NOTHING
    `, [id, alias, normalizeLocation(alias), /[\u0600-\u06ff]/u.test(alias) ? 'ar' : 'en']);
  }
}

/**
 * @param {import('pg').PoolClient} client
 * @param {(kind: string, table: string) => string} unaudited
 */
async function importCurated(client, unaudited) {
  // Keep IDs from earlier ingests for referential integrity while deactivating reclassified legacy city rows.
  for (const legacy of reclassifiedCities) {
    await client.query(`
      UPDATE cities SET is_active = false
      WHERE id = $1 AND slug = $2 AND is_active${unaudited('city', 'cities')}
    `, [legacy.techLabsId, legacy.legacySlug]);
  }
  for (const location of curatedCities) {
    const lon = 'longitude' in location ? location.longitude : null;
    const lat = 'latitude' in location ? location.latitude : null;
    await client.query(`
      INSERT INTO cities (id, governorate_id, slug, name_ar, name_en, center)
      VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
      ON CONFLICT (id) DO UPDATE SET center = EXCLUDED.center
      WHERE cities.center IS NULL AND EXCLUDED.center IS NOT NULL${unaudited('city', 'cities')}
    `, [location.id, location.governorateId, location.slug, location.nameAr, location.nameEn, lon, lat]);
    await addAliases(client, 'city', location.id, location.nameAr, location.nameEn);
    await addExtraAliases(client, 'city', location.id, 'extraAliases' in location ? location.extraAliases : undefined);
  }
  for (const location of curatedDistricts) {
    const lon = 'longitude' in location ? location.longitude : null;
    const lat = 'latitude' in location ? location.latitude : null;
    await client.query(`
      INSERT INTO districts (id, city_id, slug, name_ar, name_en, center)
      VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
      ON CONFLICT (id) DO UPDATE SET center = EXCLUDED.center
      WHERE districts.center IS NULL AND EXCLUDED.center IS NOT NULL${unaudited('district', 'districts')}
    `, [location.id, location.cityId, location.slug, location.nameAr, location.nameEn, lon, lat]);
    await addAliases(client, 'district', location.id, location.nameAr, location.nameEn);
    await addExtraAliases(client, 'district', location.id, 'extraAliases' in location ? location.extraAliases : undefined);
  }
  for (const location of curatedCompounds) {
    const lon = 'longitude' in location ? location.longitude : null;
    const lat = 'latitude' in location ? location.latitude : null;
    const districtId = 'districtId' in location ? location.districtId : null;
    const developer = 'developer' in location ? location.developer : null;
    await client.query(`
      INSERT INTO compounds (id, city_id, district_id, slug, name_ar, name_en, developer_name, center)
      VALUES ($1, $2, $3, $4, $5, $6, $7, ST_SetSRID(ST_MakePoint($8, $9), 4326)::geography)
      ON CONFLICT (id) DO UPDATE SET center = EXCLUDED.center
      WHERE compounds.center IS NULL AND EXCLUDED.center IS NOT NULL${unaudited('compound', 'compounds')}
    `, [location.id, location.cityId, districtId, location.slug, location.nameAr, location.nameEn, developer, lon, lat]);
    await addAliases(client, 'compound', location.id, location.nameAr, location.nameEn);
    await addExtraAliases(client, 'compound', location.id, 'extraAliases' in location ? location.extraAliases : undefined);
  }
}
