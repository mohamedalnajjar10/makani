import {z} from 'zod';

const longTerm = ['MONTHLY', 'YEARLY'];
const bedrooms = z.number().int().min(0).max(100);
const floor = z.number().int().min(-10).max(200);
const floorCount = z.number().int().min(1).max(200);
const roomCount = z.number().int().min(1).max(100);
const height = z.number().positive().max(100);

/**
 * @param {number} id
 * @param {string} slug
 * @param {number} groupId
 * @param {string} nameAr
 * @param {string} nameEn
 * @param {Record<string, z.ZodType>} attributes
 * @param {string[]} [rentPeriods]
 */
function category(id, slug, groupId, nameAr, nameEn, attributes, rentPeriods = longTerm) {
  const submitSchema = z.strictObject(attributes);
  return {
    metadata: {id, slug, groupId, nameAr, nameEn, allowedPurposes: ['SALE', 'RENT'], allowedRentPeriods: rentPeriods, version: 1},
    draftSchema: submitSchema.partial(),
    submitSchema,
  };
}

export const categoryGroups = [
  {id: 1, slug: 'residential', nameAr: 'سكني', nameEn: 'Residential'},
  {id: 2, slug: 'commercial', nameAr: 'تجاري', nameEn: 'Commercial'},
  {id: 3, slug: 'land', nameAr: 'أراضٍ', nameEn: 'Land'},
];

export const propertyCategories = [
  category(1, 'apartments', 1, 'شقق', 'Apartments', {bedrooms, floor: floor.optional()}),
  category(2, 'villas', 1, 'فيلات', 'Villas', {bedrooms, floors: floorCount.optional()}),
  category(3, 'duplex-penthouse', 1, 'دوبلكس وبنتهاوس', 'Duplex and penthouse', {bedrooms, floor: floor.optional()}),
  category(4, 'studios', 1, 'استوديوهات', 'Studios', {bedrooms: z.number().int().min(0).max(1), floor: floor.optional()}),
  category(5, 'chalets', 1, 'شاليهات', 'Chalets', {
    bedrooms,
    sea_view: z.boolean().default(false),
    distance_to_beach_m: z.number().int().min(0).max(20000).optional(),
    village_name: z.string().trim().min(1).max(120).optional(),
  }, ['DAILY', 'WEEKLY', 'MONTHLY']),
  category(6, 'houses-buildings', 1, 'بيوت وعمارات', 'Houses and buildings', {bedrooms, floors: floorCount.optional()}),
  category(7, 'shops', 2, 'محلات', 'Shops', {frontage_m: z.number().positive().max(1000).optional(), floor: floor.optional()}),
  category(8, 'offices', 2, 'مكاتب', 'Offices', {rooms: roomCount.optional(), floor: floor.optional()}),
  category(9, 'clinics', 2, 'عيادات', 'Clinics', {rooms: roomCount.optional(), floor: floor.optional(), is_licensed: z.boolean().optional()}),
  category(10, 'warehouses', 2, 'مخازن', 'Warehouses', {ceiling_height_m: height.optional(), loading_dock: z.boolean().optional()}),
  category(11, 'lands', 3, 'أراضٍ', 'Land', {
    land_use: z.enum(['RESIDENTIAL', 'COMMERCIAL', 'AGRICULTURAL', 'INDUSTRIAL']),
    street_width_m: z.number().min(0).max(200).optional(),
    frontage_m: z.number().positive().optional(),
    is_licensed: z.boolean().optional(),
  }),
];

export const propertyAmenities = [
  {id: 1, slug: 'elevator', nameAr: 'مصعد', nameEn: 'Elevator', categoryIds: [1, 3, 4, 6, 7, 8, 9]},
  {id: 2, slug: 'parking', nameAr: 'موقف سيارات', nameEn: 'Parking', categoryIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]},
  {id: 3, slug: 'security', nameAr: 'أمن', nameEn: 'Security', categoryIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]},
  {id: 4, slug: 'pool', nameAr: 'حمام سباحة', nameEn: 'Pool', categoryIds: [1, 2, 3, 4, 5, 6]},
  {id: 5, slug: 'garden', nameAr: 'حديقة', nameEn: 'Garden', categoryIds: [1, 2, 3, 5, 6]},
  {id: 6, slug: 'ac', nameAr: 'تكييف', nameEn: 'Air conditioning', categoryIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]},
  {id: 7, slug: 'gas', nameAr: 'غاز طبيعي', nameEn: 'Natural gas', categoryIds: [1, 2, 3, 4, 5, 6, 7]},
  {id: 8, slug: 'balcony', nameAr: 'شرفة', nameEn: 'Balcony', categoryIds: [1, 2, 3, 4, 5, 6, 8, 9]},
  {id: 9, slug: 'sea_view', nameAr: 'إطلالة بحرية', nameEn: 'Sea view', categoryIds: [1, 2, 3, 4, 5, 6]},
];

/** @param {string} slug */
export function findPropertyCategory(slug) {
  return propertyCategories.find(item => item.metadata.slug === slug);
}

/**
 * @param {string} slug
 * @param {'SALE' | 'RENT'} purpose
 */
export function categorySubmissionSchema(slug, purpose) {
  const category = findPropertyCategory(slug);
  if (!category?.metadata.allowedPurposes.includes(purpose)) return undefined;

  const base = z.strictObject({attributes: category.submitSchema});
  if (purpose === 'SALE') return base;

  return base.extend({rentPeriod: z.enum(category.metadata.allowedRentPeriods)});
}
