import {createHash} from 'node:crypto';
import {BadRequestException} from '@nestjs/common';
import {categorySubmissionSchema, listingContent, propertyAmenities, propertyCategories} from '@makani/validation';

/** @typedef {import('pg').PoolClient} Client */
/** @typedef {import('pg').QueryResultRow} Row */
/** @typedef {import('zod').infer<typeof listingContent>} Content */

/** @param {Client} db @param {Content['location']} location */
async function safeLocation(db, location) {
  const {governorateId, cityId, districtId, compoundId, precision, pin} = location;
  const {rows: [area]} = await db.query(`
    SELECT ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng, district_id FROM (
      SELECT COALESCE(co.center,d.center,c.center,g.center) AS center, d.id AS district_id
      FROM governorates g JOIN cities c ON c.governorate_id = g.id AND c.is_active
      LEFT JOIN compounds co ON co.city_id = c.id AND co.id = $4 AND co.is_active
      LEFT JOIN districts d ON d.city_id = c.id AND d.id = COALESCE($3,co.district_id) AND d.is_active
      WHERE g.id = $1 AND c.id = $2 AND g.is_active AND ($3::int IS NULL OR d.id IS NOT NULL)
        AND ($4::int IS NULL OR (co.id IS NOT NULL AND co.district_id IS NOT DISTINCT FROM d.id))
    ) area
  `, [governorateId, cityId, districtId ?? null, compoundId ?? null]);
  if (!area) throw new BadRequestException({code: 'INVALID_LOCATION_HIERARCHY'});
  const cellCenter = (/** @type {number} */ value) => Number(((Math.floor(value / 0.003) + 0.5) * 0.003).toFixed(6));
  const point = precision === 'EXACT' ? pin : pin ? {lat: cellCenter(pin.lat), lng: cellCenter(pin.lng)}
    : area.lat === null ? null : {lat: area.lat, lng: area.lng};
  const district = districtId ?? /** @type {number|null} */ (area.district_id);
  return {precision, areaIds: [governorateId, cityId, district, compoundId].filter(id => id != null), point};
}

/** @param {Client} db @param {Row} property @param {Row} revision */
export async function validatedSubmission(db, property, revision) {
  const parsed = listingContent.safeParse(revision.content);
  if (!parsed.success) throw new BadRequestException({code: 'LISTING_' + String(parsed.error.issues[0]?.path[0] ?? 'CONTENT').toUpperCase()});
  const data = parsed.data;
  const category = propertyCategories.find(entry => entry.metadata.id === property.category_id);
  const rental = property.purpose === 'RENT';
  const attributes = category && categorySubmissionSchema(category.metadata.slug, property.purpose);
  if (!attributes?.safeParse({attributes: data.attributes, ...(rental ? {rentPeriod: data.rentPeriod} : {})}).success ||
    (rental !== (data.rentPeriod !== null))) throw new BadRequestException({code: 'INVALID_CATEGORY_DETAILS'});
  const {rowCount: activeCategory} = await db.query(
    'SELECT 1 FROM categories WHERE id = $1 AND is_active AND $2::listing_purpose = ANY(allowed_purposes)',
    [property.category_id, property.purpose],
  );
  if (!activeCategory) throw new BadRequestException({code: 'INVALID_CATEGORY'});
  if (!data.amenities.every(id => propertyAmenities.some(item => item.id === id && item.categoryIds.includes(property.category_id)))) {
    throw new BadRequestException({code: 'INVALID_AMENITIES'});
  }
  if (data.amenities.length > 0) {
    const {rows: [activeAmenities]} = await db.query(
      'SELECT count(*)::int AS active FROM amenities WHERE id = ANY($1::int[]) AND is_active',
      [data.amenities],
    );
    if (activeAmenities.active !== data.amenities.length) throw new BadRequestException({code: 'INVALID_AMENITIES'});
  }
  const {rows: [media]} = await db.query(`
    SELECT count(*)::int AS ready FROM media_assets
    WHERE property_id = $1 AND id = ANY($2::uuid[]) AND status = 'READY' AND revoked_at IS NULL
  `, [property.id, revision.photos]);
  if (!media.ready || media.ready !== revision.photos.length) throw new BadRequestException({code: 'PHOTOS_NOT_READY'});
  return {data, location: await safeLocation(db, data.location),
    hash: createHash('sha256').update(JSON.stringify([revision.content, revision.photos])).digest('hex')};
}

/** @param {Row} approved @param {Row} editor */
export function materiallyChanged(approved, editor) {
  const a = listingContent.parse(approved.content);
  const b = listingContent.parse(editor.content);
  const price = BigInt(a.priceEgp);
  const delta = BigInt(b.priceEgp) - price;
  return (delta < 0n ? -delta : delta) * 100n >= price * 30n ||
    JSON.stringify(a.location) !== JSON.stringify(b.location) ||
    JSON.stringify(a.attributes) !== JSON.stringify(b.attributes) ||
    Math.abs(a.areaSqm - b.areaSqm) >= a.areaSqm * 0.1 ||
    a.rentPeriod !== b.rentPeriod || a.payment !== b.payment ||
    editor.photos.some((/** @type {string} */ id) => !approved.photos.includes(id));
}
