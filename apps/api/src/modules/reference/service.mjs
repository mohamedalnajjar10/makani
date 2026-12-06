import {NotFoundException, BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {
  amenitiesResponse, attributesResponse, categoriesResponse, categorySubmissionSchema, findPropertyCategory,
  locationList, locationMatches, referenceId, referencePath, referenceSearch, referenceSlug,
} from '@makani/validation';

const names = 'id, slug, name_ar AS "nameAr", name_en AS "nameEn"';
const position = `CASE WHEN center IS NOT NULL THEN
  json_build_object('latitude', ST_Y(center::geometry), 'longitude', ST_X(center::geometry))
  ELSE NULL END AS center`;
const locationFields = `${names}, ${position}`;

/** @template T @param {z.ZodType<T>} schema @param {unknown} input */
function parseInput(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

export class ReferenceService {
  /** @param {import('./repository.mjs').ReferenceRepository} repository */
  constructor(repository) {
    this.repository = repository;
  }

  async categories() {
    return categoriesResponse.parse(await this.repository.rows(`
      SELECT ${names}, group_id AS "groupId", icon, attributes_schema_version AS version,
        allowed_purposes::text[] AS "allowedPurposes", allowed_rent_periods::text[] AS "allowedRentPeriods"
      FROM categories WHERE is_active ORDER BY id
    `));
  }

  async amenities() {
    return amenitiesResponse.parse(await this.repository.rows(`
      SELECT ${names}, applicable_category_ids AS "categoryIds" FROM amenities ORDER BY id
    `));
  }

  /** @param {string} rawSlug */
  async attributes(rawSlug) {
    const slug = parseInput(referenceSlug, rawSlug);
    const [row] = await this.repository.rows('SELECT attributes_schema_version AS version FROM categories WHERE is_active AND slug = $1', [slug]);
    const category = findPropertyCategory(slug);
    const sale = categorySubmissionSchema(slug, 'SALE');
    const rent = categorySubmissionSchema(slug, 'RENT');
    if (!row || !category || !sale || !rent) throw new NotFoundException();
    return attributesResponse.parse({version: row.version,
      draft: z.toJSONSchema(category.draftSchema), sale: z.toJSONSchema(sale), rent: z.toJSONSchema(rent)});
  }

  async governorates() {
    return locationList.parse(await this.repository.rows(`
      SELECT ${locationFields} FROM governorates WHERE is_active ORDER BY sort_order, id
    `));
  }

  /** @param {string} rawSlug */
  async cities(rawSlug) {
    const slug = parseInput(referenceSlug, rawSlug);
    const [parent] = await this.repository.rows('SELECT id FROM governorates WHERE is_active AND slug = $1', [slug]);
    if (!parent) throw new NotFoundException();
    return locationList.parse(await this.repository.rows(`
      SELECT ${locationFields} FROM cities WHERE is_active AND governorate_id = $1 ORDER BY id
    `, [parent.id]));
  }

  /** @param {'districts' | 'compounds'} table @param {string} rawId */
  async cityChildren(table, rawId) {
    const id = parseInput(referenceId, rawId);
    const [parent] = await this.repository.rows(`
      SELECT c.id FROM cities c JOIN governorates g ON g.id = c.governorate_id
      WHERE c.id = $1 AND c.is_active AND g.is_active
    `, [id]);
    if (!parent) throw new NotFoundException();
    return locationList.parse(await this.repository.rows(`
      SELECT ${locationFields} FROM ${table} WHERE is_active AND city_id = $1 ORDER BY id
    `, [id]));
  }

  /** @param {string} rawPath */
  async resolve(rawPath) {
    const [governorateSlug, citySlug, districtOrCompound, compoundSlug] = parseInput(referencePath, rawPath).split('/');
    const governorate = (await this.governorates()).find(row => row.slug === governorateSlug);
    if (!governorate) throw new NotFoundException();
    const path = [{...governorate, type: 'GOVERNORATE'}];
    if (!citySlug) return locationMatches.parse(path);

    const city = (await this.cities(governorateSlug)).find(row => row.slug === citySlug);
    if (!city) throw new NotFoundException();
    path.push({...city, type: 'CITY'});
    if (!districtOrCompound) return locationMatches.parse(path);

    const district = (await this.cityChildren('districts', String(city.id))).find(row => row.slug === districtOrCompound);
    if (district) path.push({...district, type: 'DISTRICT'});
    if (district && !compoundSlug) return locationMatches.parse(path);
    if (compoundSlug && !district) throw new NotFoundException();
    const [compound] = await this.repository.rows(`
      SELECT ${locationFields} FROM compounds
      WHERE city_id = $1 AND slug = $2 AND is_active AND ($3::int IS NULL OR district_id = $3)
    `, [city.id, compoundSlug ?? districtOrCompound, district?.id ?? null]);
    if (!compound) throw new NotFoundException();
    return locationMatches.parse([...path, {...compound, type: 'COMPOUND'}]);
  }

  /** @param {string} rawQuery */
  async autocomplete(rawQuery) {
    const query = parseInput(referenceSearch, rawQuery).normalize('NFKC').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
      .replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/ى/gu, 'ي')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (query.length < 2) return [];
    return locationMatches.parse(await this.repository.rows(`
      WITH locations AS (
        SELECT 'GOVERNORATE' AS type, g.id, g.slug, g.name_ar, g.name_en, g.center FROM governorates g WHERE g.is_active
        UNION ALL
        SELECT 'CITY', c.id, c.slug, c.name_ar, c.name_en, c.center FROM cities c
          JOIN governorates g ON g.id = c.governorate_id WHERE c.is_active AND g.is_active
        UNION ALL
        SELECT 'DISTRICT', d.id, d.slug, d.name_ar, d.name_en, d.center FROM districts d
          JOIN cities c ON c.id = d.city_id JOIN governorates g ON g.id = c.governorate_id
          WHERE d.is_active AND c.is_active AND g.is_active
        UNION ALL
        SELECT 'COMPOUND', p.id, p.slug, p.name_ar, p.name_en, p.center FROM compounds p
          JOIN cities c ON c.id = p.city_id JOIN governorates g ON g.id = c.governorate_id
          WHERE p.is_active AND c.is_active AND g.is_active
      ), candidates AS (
        SELECT DISTINCT match.type, match.id FROM location_aliases a
        CROSS JOIN LATERAL (VALUES ('GOVERNORATE', a.governorate_id), ('CITY', a.city_id),
          ('DISTRICT', a.district_id), ('COMPOUND', a.compound_id)) AS match(type, id)
        WHERE a.alias_normalized LIKE $1 AND match.id IS NOT NULL
      )
      SELECT ${locationFields}, type FROM locations JOIN candidates USING (type, id) ORDER BY type, id LIMIT 20
    `, [`%${query}%`]));
  }
}
