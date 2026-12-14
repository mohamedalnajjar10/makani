import {z} from 'zod';
import {referenceId, referenceSlug} from './reference.mjs';

/**
 * Shared Arabic & bilingual text normalizer (Master Plan Section 12.5).
 * Applied identically to indexed searchText and user search queries.
 * @param {string} value
 */
export function normalizeArabicText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ة/gu, 'ه')
    .replace(/ى/gu, 'ي')
    .replace(/ؤ/gu, 'و')
    .replace(/ئ/gu, 'ي')
    .replace(/[٠-٩]/gu, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/gu, digit => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Computes monthly equivalent EGP for rent comparisons across DAILY/WEEKLY/MONTHLY/YEARLY.
 * Master Plan Section 12.3:
 * DAILY × 30, WEEKLY × 30/7, MONTHLY × 1, YEARLY ÷ 12.
 * @param {number} priceEgp
 * @param {'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | null | undefined} rentPeriod
 * @returns {number | null}
 */
export function calculateMonthlyEquivalentEgp(priceEgp, rentPeriod) {
  if (!Number.isFinite(priceEgp) || priceEgp < 0 || !rentPeriod) return null;
  switch (rentPeriod) {
    case 'DAILY':
      return Math.round(priceEgp * 30);
    case 'WEEKLY':
      return Math.round((priceEgp * 30) / 7);
    case 'MONTHLY':
      return Math.round(priceEgp);
    case 'YEARLY':
      return Math.round(priceEgp / 12);
    default:
      return null;
  }
}

/**
 * General real-estate synonyms ONLY (Master Plan Section 12.3 & 12.6).
 * Location names are NEVER placed in Meilisearch synonyms — location aliases live
 * on the entity's location_aliases and containment lives in the location hierarchy.
 */
export const GENERAL_SEARCH_SYNONYMS = {
  'شقه': ['apartment', 'flat', 'شقق'],
  'شقق': ['شقه', 'apartment', 'apartments', 'flat'],
  'apartment': ['شقه', 'flat', 'apartments'],
  'apartments': ['apartment', 'شقه', 'شقق', 'flat'],
  'flat': ['apartment', 'شقه'],
  'فيلا': ['villa', 'فيلات', 'فلل'],
  'villa': ['فيلا', 'villas'],
  'شاليه': ['chalet', 'شاليهات'],
  'chalet': ['شاليه', 'chalets'],
  'دوبلكس': ['duplex'],
  'duplex': ['دوبلكس'],
  'استوديو': ['studio'],
  'studio': ['استوديو'],
  'بنتهاوس': ['penthouse'],
  'penthouse': ['بنتهاوس'],
  'تاون هاوس': ['townhouse'],
  'townhouse': ['تاون هاوس'],
  'ارض': ['land', 'اراضي'],
  'land': ['ارض'],
  'محل': ['shop', 'retail', 'تجاري'],
  'shop': ['محل', 'retail'],
  'مكتب': ['office', 'اداري'],
  'office': ['مكتب'],
  'ايجار': ['rent', 'للايجار', 'rental'],
  'للايجار': ['ايجار', 'rent'],
  'rent': ['ايجار', 'للايجار', 'rental'],
  'بيع': ['sale', 'للبيع', 'تمليك'],
  'للبيع': ['بيع', 'sale'],
  'sale': ['بيع', 'للبيع'],
  'مفروش': ['furnished', 'مفروشه'],
  'مفروشه': ['مفروش', 'furnished'],
  'furnished': ['مفروش', 'مفروشه'],
};

export const searchPurpose = z.enum(['RENT', 'SALE']);
export const searchRentPeriod = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);
export const searchRentContract = z.enum(['NEW_LAW', 'OLD_LAW']);
export const searchFurnishing = z.enum(['UNFURNISHED', 'SEMI_FURNISHED', 'FURNISHED']);
export const searchFinishing = z.enum(['CORE_SHELL', 'SEMI_FINISHED', 'FULLY_FINISHED', 'SUPER_LUX', 'ULTRA_LUX']);
export const searchSalePayment = z.enum(['CASH', 'INSTALLMENTS', 'MORTGAGE']);
export const searchListerType = z.enum(['OWNER', 'BROKER', 'DEVELOPER']);
export const searchLocationPrecision = z.enum(['EXACT', 'APPROXIMATE', 'AREA_ONLY']);
export const searchSort = z.enum([
  'featured',
  'newest',
  'price_asc',
  'price_desc',
  'area_asc',
  'area_desc',
  'nearest',
]);

const optionalPositiveInt = z.coerce.number().int().nonnegative().optional();
const optionalBool = z.preprocess(
  value => {
    if (value === '' || value === undefined || value === null) return undefined;
    if (value === 'true' || value === '1' || value === true) return true;
    if (value === 'false' || value === '0' || value === false) return false;
    return value;
  },
  z.boolean().optional(),
);

const optionalNumberList = z.preprocess(
  value => {
    if (value === undefined || value === null || value === '') return undefined;
    const raw = Array.isArray(value) ? value : String(value).split(',');
    return raw.map(item => Number(String(item).trim())).filter(item => Number.isFinite(item));
  },
  z.array(z.number().int().positive()).max(20).optional(),
);

/**
 * Bbox string format: "minLng,minLat,maxLng,maxLat" constrained to Egypt bounds.
 */
export const egyptBbox = z.string().regex(
  /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/,
  'bbox must be minLng,minLat,maxLng,maxLat',
).refine(value => {
  const [minLng, minLat, maxLng, maxLat] = value.split(',').map(Number);
  return Number.isFinite(minLng) && Number.isFinite(minLat) && Number.isFinite(maxLng) && Number.isFinite(maxLat)
    && minLng < maxLng && minLat < maxLat
    && minLat >= 22 && maxLat <= 31.7
    && minLng >= 24.7 && maxLng <= 37;
}, 'bbox coordinates must be within Egypt bounds with min < max');

export const searchPropertiesQuery = z.object({
  q: z.string().trim().max(120).optional(),
  purpose: searchPurpose.optional(),
  category: referenceSlug.optional(),
  categoryId: referenceId.optional(),
  gov: referenceSlug.optional(),
  governorateId: referenceId.optional(),
  city: referenceSlug.optional(),
  cityId: referenceId.optional(),
  district: referenceSlug.optional(),
  districtId: referenceId.optional(),
  compound: referenceSlug.optional(),
  compoundId: referenceId.optional(),
  priceMin: optionalPositiveInt,
  priceMax: optionalPositiveInt,
  areaMin: optionalPositiveInt,
  areaMax: optionalPositiveInt,
  beds: z.coerce.number().int().min(0).max(20).optional(),
  baths: z.coerce.number().int().min(0).max(20).optional(),
  finishing: searchFinishing.optional(),
  furnishing: searchFurnishing.optional(),
  rentPeriod: searchRentPeriod.optional(),
  rentContract: searchRentContract.optional(),
  isSeasonal: optionalBool,
  salePayment: searchSalePayment.optional(),
  amenities: optionalNumberList,
  listerType: searchListerType.optional(),
  bbox: egyptBbox.optional(),
  lat: z.coerce.number().min(22).max(31.7).optional(),
  lng: z.coerce.number().min(24.7).max(37).optional(),
  radiusKm: z.coerce.number().min(0.5).max(100).optional(),
  sort: searchSort.default('featured'),
  page: z.coerce.number().int().min(1).max(50).default(1),
  limit: z.coerce.number().int().min(1).max(40).default(20),
});

export const publicGeoPoint = z.object({
  lat: z.number().min(22).max(31.7),
  lng: z.number().min(24.7).max(37),
});

export const publicSearchHit = z.object({
  id: z.string(),
  refCode: z.string(),
  slug: z.string(),
  revisionId: z.string(),
  stateVersion: z.number().int().nonnegative(),
  purpose: searchPurpose,
  categoryId: z.number().int(),
  categorySlug: z.string(),
  categoryNameAr: z.string(),
  categoryNameEn: z.string(),
  titleAr: z.string(),
  titleEn: z.string().nullable(),
  descriptionAr: z.string().optional(),
  descriptionEn: z.string().nullable().optional(),
  priceEgp: z.number().int().nonnegative(),
  rentPeriod: searchRentPeriod.nullable(),
  monthlyEquivalentEgp: z.number().int().nonnegative().nullable(),
  rentContract: searchRentContract.nullable(),
  isSeasonal: z.boolean(),
  furnishing: searchFurnishing.nullable(),
  areaSqm: z.number().int().positive(),
  pricePerSqm: z.number().int().nonnegative(),
  bedrooms: z.number().int().nonnegative().nullable(),
  bathrooms: z.number().int().nonnegative().nullable(),
  finishingType: searchFinishing.nullable(),
  salePayment: z.array(searchSalePayment),
  amenityIds: z.array(z.number().int()),
  governorateId: z.number().int(),
  governorateSlug: z.string(),
  cityId: z.number().int(),
  citySlug: z.string(),
  districtId: z.number().int().nullable(),
  districtSlug: z.string().nullable(),
  compoundId: z.number().int().nullable(),
  compoundSlug: z.string().nullable(),
  locationNamesAr: z.array(z.string()),
  locationNamesEn: z.array(z.string()),
  locationPrecision: searchLocationPrecision,
  geo: publicGeoPoint.nullable(),
  isFeatured: z.boolean(),
  featuredRank: z.number().int().nonnegative(),
  publishedAt: z.number().int().nonnegative(),
  coverUrl: z.string().nullable(),
  galleryUrls: z.array(z.string()).default([]),
  mediaCount: z.number().int().nonnegative(),
  listerType: searchListerType,
  isVerifiedLister: z.boolean(),
});

export const searchPropertiesResponse = z.object({
  items: z.array(publicSearchHit),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
  priceFieldUsed: z.enum(['priceEgp', 'monthlyEquivalentEgp']),
  engine: z.enum(['meilisearch', 'postgres_fallback']),
  cached: z.boolean(),
  processingTimeMs: z.number().nonnegative(),
});

export const facetBucket = z.object({
  value: z.string(),
  count: z.number().int().nonnegative(),
});

export const searchFacetsResponse = z.object({
  total: z.number().int().nonnegative(),
  engine: z.enum(['meilisearch', 'postgres_fallback']),
  cached: z.boolean(),
  facets: z.object({
    purpose: z.array(facetBucket),
    categorySlug: z.array(facetBucket),
    governorateSlug: z.array(facetBucket),
    citySlug: z.array(facetBucket),
    districtSlug: z.array(facetBucket),
    furnishing: z.array(facetBucket),
    rentPeriod: z.array(facetBucket),
    finishingType: z.array(facetBucket),
    bedrooms: z.array(facetBucket),
  }),
});

export const mapClustersQuery = searchPropertiesQuery.extend({
  bbox: egyptBbox,
  zoom: z.coerce.number().min(4).max(18).default(10),
});

export const mapClusterItem = z.object({
  id: z.string(),
  type: z.enum(['cluster', 'property']),
  count: z.number().int().positive(),
  lat: z.number().min(22).max(31.7),
  lng: z.number().min(24.7).max(37),
  labelAr: z.string(),
  labelEn: z.string(),
  minPriceEgp: z.number().int().nonnegative(),
  maxPriceEgp: z.number().int().nonnegative(),
  refCode: z.string().nullable(),
  slug: z.string().nullable(),
  purpose: searchPurpose.nullable(),
  rentPeriod: searchRentPeriod.nullable(),
  locationPrecision: searchLocationPrecision.nullable(),
});

export const mapClustersResponse = z.object({
  zoom: z.number(),
  level: z.enum(['governorate', 'city', 'district', 'pin']),
  total: z.number().int().nonnegative(),
  engine: z.enum(['meilisearch', 'postgres_fallback']),
  cached: z.boolean(),
  clusters: z.array(mapClusterItem),
});

export const publicPropertyDetailResponse = z.object({
  property: publicSearchHit,
  status: z.enum(['PUBLISHED', 'SOLD', 'RENTED', 'EXPIRED', 'ARCHIVED']),
  similar: z.array(publicSearchHit),
});

export const sitemapEntry = z.object({
  refCode: z.string(),
  slug: z.string(),
  updatedAt: z.string(),
});

export const sitemapLocationEntry = z.object({
  purpose: z.enum(['rent', 'sale']),
  categorySlug: z.string(),
  locationPath: z.string(),
  count: z.number().int().positive(),
});

export const sitemapEntriesResponse = z.object({
  properties: z.array(sitemapEntry),
  locations: z.array(sitemapLocationEntry),
  totalProperties: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const adminReindexResponse = z.object({
  status: z.literal('reindexed'),
  indexName: z.string(),
  indexedCount: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
});
