import {categoryGroups, propertyAmenities, propertyCategories} from '@makani/validation';

/** @param {import('pg').PoolClient} client */
export async function seedCategories(client) {
  await client.query('BEGIN');
  try {
    for (const group of categoryGroups) {
      await client.query(`
        INSERT INTO category_groups (id, slug, name_ar, name_en, sort_order)
        VALUES ($1, $2, $3, $4, $1::smallint)
        ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name_ar = EXCLUDED.name_ar,
          name_en = EXCLUDED.name_en, sort_order = EXCLUDED.sort_order
      `, [group.id, group.slug, group.nameAr, group.nameEn]);
    }
    for (const {metadata} of propertyCategories) {
      await client.query(`
        INSERT INTO categories (id, group_id, slug, name_ar, name_en, allowed_purposes,
          allowed_rent_periods, attributes_schema_version, icon)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $3)
        ON CONFLICT (id) DO UPDATE SET group_id = EXCLUDED.group_id, slug = EXCLUDED.slug,
          name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en,
          allowed_purposes = EXCLUDED.allowed_purposes, allowed_rent_periods = EXCLUDED.allowed_rent_periods,
          attributes_schema_version = EXCLUDED.attributes_schema_version
      `, [metadata.id, metadata.groupId, metadata.slug, metadata.nameAr, metadata.nameEn,
        metadata.allowedPurposes, metadata.allowedRentPeriods, metadata.version]);
    }
    for (const item of propertyAmenities) {
      await client.query(`
        INSERT INTO amenities (id, slug, name_ar, name_en, applicable_category_ids)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name_ar = EXCLUDED.name_ar,
          name_en = EXCLUDED.name_en, applicable_category_ids = EXCLUDED.applicable_category_ids
      `, [item.id, item.slug, item.nameAr, item.nameEn, item.categoryIds]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
