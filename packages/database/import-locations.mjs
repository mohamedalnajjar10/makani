import {readFile} from 'node:fs/promises';
import {curatedCities, curatedCompounds, curatedDistricts} from './curated-locations.mjs';

/** @param {string} value */
export function normalizeLocation(value) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/ى/gu, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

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
const reclassifiedCities = new Set([109]);

/** @param {import('pg').PoolClient} client */
export async function importEgyptLocations(client) {
  const [governorates, cities] = await Promise.all([sourceRows('governorates'), sourceRows('cities')]);
  await client.query('BEGIN');
  try {
    for (const record of governorates) {
      const id = Number(record.id);
      const nameAr = record.governorate_name_ar.trim();
      const nameEn = record.governorate_name_en.trim();
      await client.query(`
        INSERT INTO governorates (id, slug, name_ar, name_en, sort_order)
        VALUES ($1, $2, $3, $4, $1::smallint) ON CONFLICT (id) DO NOTHING
      `, [id, slugify(nameEn) || `governorate-${id}`, nameAr, nameEn]);
      await addAliases(client, 'governorate', id, nameAr, nameEn);
    }
    const slugs = new Set();
    for (const record of cities) {
      const id = Number(record.id);
      if (reclassifiedCities.has(id)) continue;
      const governorateId = Number(record.governorate_id);
      const nameAr = record.city_name_ar.trim();
      const nameEn = record.city_name_en.trim();
      const base = citySlugs.get(id) ?? (slugify(nameEn) || `city-${id}`);
      const slug = slugs.has(`${governorateId}/${base}`) ? `${base}-${id}` : base;
      slugs.add(`${governorateId}/${slug}`);
      await client.query(`
        INSERT INTO cities (id, governorate_id, slug, name_ar, name_en)
        VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING
      `, [id, governorateId, slug, nameAr, nameEn]);
      await addAliases(client, 'city', id, nameAr, nameEn);
    }
    // GeoNames 7799991. Preserve corrections applied after the initial import.
    await client.query(`
      UPDATE cities SET center = ST_SetSRID(ST_MakePoint(31.47, 30.03), 4326)::geography
      WHERE id = 17 AND center IS NULL
    `);
    await importCurated(client);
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

/** @param {import('pg').PoolClient} client */
async function importCurated(client) {
  // Keep IDs from earlier ingests for referential integrity.
  await client.query("UPDATE cities SET is_active = false WHERE id = 109 AND slug = 'smouha' AND is_active");
  for (const location of curatedCities) {
    await client.query(`
      INSERT INTO cities (id, governorate_id, slug, name_ar, name_en) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO NOTHING
    `, [location.id, location.governorateId, location.slug, location.nameAr, location.nameEn]);
    await addAliases(client, 'city', location.id, location.nameAr, location.nameEn);
  }
  for (const location of curatedDistricts) {
    await client.query(`
      INSERT INTO districts (id, city_id, slug, name_ar, name_en, center)
      VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
      ON CONFLICT (id) DO NOTHING
    `, [location.id, location.cityId, location.slug, location.nameAr, location.nameEn, location.longitude ?? null, location.latitude ?? null]);
    await addAliases(client, 'district', location.id, location.nameAr, location.nameEn);
    for (const alias of location.extraAliases ?? []) {
      await client.query(`
        INSERT INTO location_aliases (district_id, alias, alias_normalized, locale, kind)
        VALUES ($1, $2, $3, $4, 'COLLOQUIAL') ON CONFLICT DO NOTHING
      `, [location.id, alias, normalizeLocation(alias), /[\u0600-\u06ff]/u.test(alias) ? 'ar' : 'en']);
    }
  }
  for (const location of curatedCompounds) {
    await client.query(`
      INSERT INTO compounds (id, city_id, district_id, slug, name_ar, name_en, developer_name)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING
    `, [location.id, location.cityId, location.districtId ?? null, location.slug, location.nameAr, location.nameEn, location.developer ?? null]);
    await addAliases(client, 'compound', location.id, location.nameAr, location.nameEn);
  }
}
