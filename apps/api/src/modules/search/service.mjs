import {publicPropertyEligibility} from '../../listing-sql.mjs';
import {BadRequestException, GoneException, NotFoundException} from '@nestjs/common';
import {
  adminReindexResponse,
  mapClustersResponse,
  normalizeArabicText,
  publicPropertyDetailResponse,
  searchFacetsResponse,
  searchPropertiesResponse,
  sitemapEntriesResponse,
} from '@makani/validation';
import {buildMeilisearchDocument, mapMeiliHitToPublic, MeilisearchClient} from './meilisearch.mjs';
import {PropertySearchSource, parseBbox, resolvePriceField} from './source.mjs';
import {SearchCache} from './cache.mjs';
import {SearchIndexer} from './indexer.mjs';

/**
 * Escapes a string value for a Meilisearch filter expression.
 * @param {string} value
 */
function quoteFilter(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Builds Meilisearch filter array from validated searchPropertiesQuery.
 * @param {Record<string, any>} query
 * @param {'priceEgp' | 'monthlyEquivalentEgp'} priceField
 */
export function buildMeilisearchFilters(query, priceField) {
  /** @type {string[]} */
  const filters = [];

  if (query.purpose) filters.push(`purpose = ${quoteFilter(query.purpose)}`);
  if (query.category) filters.push(`categorySlug = ${quoteFilter(query.category)}`);
  if (query.categoryId) filters.push(`categoryId = ${query.categoryId}`);
  if (query.gov) filters.push(`governorateSlug = ${quoteFilter(query.gov)}`);
  if (query.governorateId) filters.push(`governorateId = ${query.governorateId}`);
  if (query.city) filters.push(`citySlug = ${quoteFilter(query.city)}`);
  if (query.cityId) filters.push(`cityId = ${query.cityId}`);
  if (query.district) filters.push(`districtSlug = ${quoteFilter(query.district)}`);
  if (query.districtId) filters.push(`districtId = ${query.districtId}`);
  if (query.compound) filters.push(`compoundSlug = ${quoteFilter(query.compound)}`);
  if (query.compoundId) filters.push(`compoundId = ${query.compoundId}`);
  if (query.finishing) filters.push(`finishingType = ${quoteFilter(query.finishing)}`);
  if (query.furnishing) filters.push(`furnishing = ${quoteFilter(query.furnishing)}`);
  if (query.rentPeriod) filters.push(`rentPeriod = ${quoteFilter(query.rentPeriod)}`);
  if (query.rentContract) filters.push(`rentContract = ${quoteFilter(query.rentContract)}`);
  if (typeof query.isSeasonal === 'boolean') filters.push(`isSeasonal = ${query.isSeasonal ? 'true' : 'false'}`);
  if (query.salePayment) filters.push(`salePayment = ${quoteFilter(query.salePayment)}`);
  if (query.listerType) filters.push(`listerType = ${quoteFilter(query.listerType)}`);
  if (typeof query.beds === 'number') filters.push(`bedrooms >= ${query.beds}`);
  if (typeof query.baths === 'number') filters.push(`bathrooms >= ${query.baths}`);
  if (typeof query.areaMin === 'number') filters.push(`areaSqm >= ${query.areaMin}`);
  if (typeof query.areaMax === 'number') filters.push(`areaSqm <= ${query.areaMax}`);

  if (Array.isArray(query.amenities)) {
    for (const amenityId of query.amenities) {
      filters.push(`amenityIds = ${amenityId}`);
    }
  }

  if (typeof query.priceMin === 'number') filters.push(`${priceField} >= ${query.priceMin}`);
  if (typeof query.priceMax === 'number') filters.push(`${priceField} <= ${query.priceMax}`);

  if (query.bbox) {
    const {minLng, minLat, maxLng, maxLat} = parseBbox(query.bbox);
    filters.push(`_geoBoundingBox([${maxLat}, ${maxLng}], [${minLat}, ${minLng}])`);
  }

  if (typeof query.lat === 'number' && typeof query.lng === 'number' && typeof query.radiusKm === 'number') {
    filters.push(`_geoRadius(${query.lat}, ${query.lng}, ${Math.round(query.radiusKm * 1000)})`);
  }

  return filters;
}

/**
 * Builds Meilisearch sort array from validated query.
 * @param {Record<string, any>} query
 * @param {'priceEgp' | 'monthlyEquivalentEgp'} priceField
 */
export function buildMeilisearchSort(query, priceField) {
  switch (query.sort) {
    case 'newest':
      return ['publishedAt:desc'];
    case 'price_asc':
      return [`${priceField}:asc`, 'publishedAt:desc'];
    case 'price_desc':
      return [`${priceField}:desc`, 'publishedAt:desc'];
    case 'area_asc':
      return ['areaSqm:asc'];
    case 'area_desc':
      return ['areaSqm:desc'];
    case 'nearest':
      if (typeof query.lat === 'number' && typeof query.lng === 'number') {
        return [`_geoPoint(${query.lat}, ${query.lng}):asc`];
      }
      return ['publishedAt:desc'];
    case 'featured':
    default:
      return ['featuredRank:desc', 'publishedAt:desc'];
  }
}

/**
 * Aggregates public hits into zoom-appropriate map clusters (NEVER exposes locationExact).
 * @param {Array<Record<string, any>>} hits
 * @param {number} zoom
 */
function buildClustersFromHits(hits, zoom) {
  const geoHits = hits.filter(hit => hit.geo && typeof hit.geo.lat === 'number' && typeof hit.geo.lng === 'number');
  /** @type {'governorate' | 'city' | 'district' | 'pin'} */
  const level = zoom < 8 ? 'governorate' : zoom < 11 ? 'city' : zoom < 14 ? 'district' : 'pin';

  if (level === 'pin') {
    return {
      level,
      clusters: geoHits.map(hit => ({
        id: `pin:${hit.refCode}`,
        type: /** @type {const} */ ('property'),
        count: 1,
        lat: hit.geo.lat,
        lng: hit.geo.lng,
        labelAr: hit.titleAr,
        labelEn: hit.titleEn || hit.titleAr,
        minPriceEgp: hit.priceEgp,
        maxPriceEgp: hit.priceEgp,
        refCode: hit.refCode,
        slug: hit.slug,
        purpose: hit.purpose,
        rentPeriod: hit.rentPeriod ?? null,
        locationPrecision: hit.locationPrecision,
      })),
    };
  }

  /** @type {Map<string, {latSum: number, lngSum: number, count: number, minPrice: number, maxPrice: number, labelAr: string, labelEn: string}>} */
  const groups = new Map();
  for (const hit of geoHits) {
    let key;
    let labelAr;
    let labelEn;
    if (level === 'governorate') {
      key = `gov:${hit.governorateSlug}`;
      labelAr = hit.locationNamesAr[0] || hit.governorateSlug;
      labelEn = hit.locationNamesEn[0] || hit.governorateSlug;
    } else if (level === 'city') {
      key = `city:${hit.citySlug}`;
      labelAr = hit.locationNamesAr[1] || hit.locationNamesAr[0] || hit.citySlug;
      labelEn = hit.locationNamesEn[1] || hit.locationNamesEn[0] || hit.citySlug;
    } else {
      key = `district:${hit.districtSlug || hit.citySlug}`;
      labelAr = hit.locationNamesAr[2] || hit.locationNamesAr[1] || hit.citySlug;
      labelEn = hit.locationNamesEn[2] || hit.locationNamesEn[1] || hit.citySlug;
    }

    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        latSum: hit.geo.lat,
        lngSum: hit.geo.lng,
        count: 1,
        minPrice: hit.priceEgp,
        maxPrice: hit.priceEgp,
        labelAr,
        labelEn,
      });
    } else {
      existing.latSum += hit.geo.lat;
      existing.lngSum += hit.geo.lng;
      existing.count += 1;
      existing.minPrice = Math.min(existing.minPrice, hit.priceEgp);
      existing.maxPrice = Math.max(existing.maxPrice, hit.priceEgp);
    }
  }

  const clusters = [...groups.entries()].map(([id, agg]) => ({
    id,
    type: /** @type {const} */ ('cluster'),
    count: agg.count,
    lat: Math.round((agg.latSum / agg.count) * 10000) / 10000,
    lng: Math.round((agg.lngSum / agg.count) * 10000) / 10000,
    labelAr: agg.labelAr,
    labelEn: agg.labelEn,
    minPriceEgp: agg.minPrice,
    maxPriceEgp: agg.maxPrice,
    refCode: null,
    slug: null,
    purpose: null,
    rentPeriod: null,
    locationPrecision: /** @type {const} */ ('AREA_ONLY'),
  }));

  return {level, clusters};
}

export class SearchService {
  /**
   * @param {{meili?: MeilisearchClient, source?: PropertySearchSource, cache?: SearchCache, indexer?: SearchIndexer}} [deps]
   */
  constructor(deps = {}) {
    this.meili = deps.meili || new MeilisearchClient();
    this.source = deps.source || new PropertySearchSource();
    this.cache = deps.cache || new SearchCache({keyPrefix: `makani:search:${this.meili.indexName}`});
    this.indexer = deps.indexer || new SearchIndexer(this.meili, this.source, this.cache);
    /** @type {Promise<void> | null} */
    this.bootstrapPromise = null;
  }

  /**
   * Ensures Meilisearch index exists and is populated at least once if empty.
   */
  async ensureBootstrapped() {
    if (this.bootstrapPromise) return this.bootstrapPromise;
    this.bootstrapPromise = (async () => {
      try {
        await this.meili.ensureIndex();
        if (await this.meili.isEmpty()) {
          await this.indexer.reconcileIndex();
        }
      } catch {
        // If Meilisearch is temporarily unavailable, fallback handles queries cleanly.
        this.bootstrapPromise = null;
      }
    })();
    return this.bootstrapPromise;
  }

  /** @param {Record<string, any>} query */
  async searchProperties(query) {
    await this.ensureBootstrapped();
    const {value, cached} = await this.cache.getOrCompute('props', query, 60, async () => {
      const started = performance.now();
      const priceField = resolvePriceField(query);
      const filter = buildMeilisearchFilters(query, priceField);
      const sort = buildMeilisearchSort(query, priceField);
      const normalizedQ = query.q ? normalizeArabicText(query.q) : '';

      try {
        const result = await this.meili.search({
          q: normalizedQ,
          filter,
          sort,
          hitsPerPage: query.limit,
          page: query.page,
        });
        const items = (result.hits || []).map(mapMeiliHitToPublic);
        const total = Number(result.totalHits ?? result.estimatedTotalHits ?? items.length);
        return {
          items,
          total,
          page: query.page,
          limit: query.limit,
          totalPages: Number(result.totalPages ?? Math.ceil(total / query.limit)),
          priceFieldUsed: priceField,
          engine: /** @type {const} */ ('meilisearch'),
          cached: false,
          processingTimeMs: Math.max(0, Math.round((performance.now() - started) * 100) / 100),
        };
      } catch (error) {
        if (error instanceof Error && /Meilisearch HTTP 4\d\d/.test(error.message)) {
          throw new BadRequestException();
        }
        return this.source.fallbackSearch(query);
      }
    });

    return searchPropertiesResponse.parse({...value, cached});
  }

  /** @param {Record<string, any>} query */
  async getFacets(query) {
    await this.ensureBootstrapped();
    const {value, cached} = await this.cache.getOrCompute('facets', query, 60, async () => {
      const priceField = resolvePriceField(query);
      const filter = buildMeilisearchFilters(query, priceField);
      const normalizedQ = query.q ? normalizeArabicText(query.q) : '';

      try {
        const result = await this.meili.search({
          q: normalizedQ,
          filter,
          limit: 0,
          facets: [
            'purpose',
            'categorySlug',
            'governorateSlug',
            'citySlug',
            'districtSlug',
            'furnishing',
            'rentPeriod',
            'finishingType',
            'bedrooms',
          ],
        });
        const dist = result.facetDistribution || {};
        /** @param {string} name */
        const toBuckets = name => Object.entries(dist[name] || {})
          .map(([val, count]) => ({value: String(val), count: Number(count)}))
          .sort((a, b) => b.count - a.count);

        return {
          total: Number(result.estimatedTotalHits ?? 0),
          engine: /** @type {const} */ ('meilisearch'),
          cached: false,
          facets: {
            purpose: toBuckets('purpose'),
            categorySlug: toBuckets('categorySlug'),
            governorateSlug: toBuckets('governorateSlug'),
            citySlug: toBuckets('citySlug'),
            districtSlug: toBuckets('districtSlug'),
            furnishing: toBuckets('furnishing'),
            rentPeriod: toBuckets('rentPeriod'),
            finishingType: toBuckets('finishingType'),
            bedrooms: toBuckets('bedrooms'),
          },
        };
      } catch (error) {
        if (error instanceof Error && /Meilisearch HTTP 4\d\d/.test(error.message)) {
          throw new BadRequestException();
        }
        return this.source.fallbackFacets(query);
      }
    });

    return searchFacetsResponse.parse({...value, cached});
  }

  /** @param {Record<string, any>} query */
  async getMapClusters(query) {
    await this.ensureBootstrapped();
    const {value, cached} = await this.cache.getOrCompute('clusters', query, 60, async () => {
      const priceField = resolvePriceField(query);
      const filter = buildMeilisearchFilters(query, priceField);
      const normalizedQ = query.q ? normalizeArabicText(query.q) : '';

      try {
        const result = await this.meili.search({
          q: normalizedQ,
          filter,
          limit: 500,
        });
        if (result.hits?.length >= 500) return this.completeMap(query);
        const hits = (result.hits || []).map(mapMeiliHitToPublic);
        const {level, clusters} = buildClustersFromHits(hits, query.zoom);
        return {
          zoom: query.zoom,
          level,
          total: hits.length,
          engine: /** @type {const} */ ('meilisearch'),
          cached: false,
          clusters,
        };
      } catch (error) {
        if (error instanceof Error && /Meilisearch HTTP 4\d\d/.test(error.message)) {
          throw new BadRequestException();
        }
        return this.completeMap(query);
      }
    });

    return mapClustersResponse.parse({...value, cached});
  }

  /**
   * Streams clusters incrementally without buffering unbounded raw hits into heap (F-16).
   * At zoom >= 14, caps individual pins at 1000 while preserving exact total count.
   * @param {Record<string,any>} query
   */
  async completeMap(query) {
    const zoom = Number(query.zoom ?? 10);
    if (zoom >= 14) {
      const MAX_INDIVIDUAL_PINS = 1000;
      /** @type {Record<string, any>[]} */
      const clusters = [];
      const {count} = await this.source.filterPublishedDocs(query, doc => {
        if (clusters.length >= MAX_INDIVIDUAL_PINS) return;
        const hit = mapMeiliHitToPublic(doc);
        if (!hit.geo) return;
        clusters.push({
          id: hit.refCode,
          type: /** @type {const} */ ('property'),
          count: 1,
          lat: hit.geo.lat,
          lng: hit.geo.lng,
          labelAr: hit.titleAr,
          labelEn: hit.titleEn || hit.titleAr,
          minPriceEgp: hit.priceEgp,
          maxPriceEgp: hit.priceEgp,
          refCode: hit.refCode,
          slug: hit.slug,
          purpose: hit.purpose,
          rentPeriod: hit.rentPeriod,
          locationPrecision: hit.locationPrecision,
        });
      });
      return {zoom, level: /** @type {const} */ ('individual'), clusters, total: count,
        engine: /** @type {const} */ ('postgres_fallback'), cached: false};
    }

    const level = zoom <= 8 ? /** @type {const} */ ('governorate')
      : zoom <= 11 ? /** @type {const} */ ('city')
      : /** @type {const} */ ('district');
    /** @type {Map<string, {latSum: number, lngSum: number, count: number, minPrice: number, maxPrice: number, labelAr: string, labelEn: string}>} */
    const groups = new Map();
    const {count} = await this.source.filterPublishedDocs(query, doc => {
      const hit = mapMeiliHitToPublic(doc);
      if (!hit.geo) return;
      let key;
      let labelAr;
      let labelEn;
      if (level === 'governorate') {
        key = `gov:${hit.governorateSlug}`;
        labelAr = hit.locationNamesAr[0] || hit.governorateSlug;
        labelEn = hit.locationNamesEn[0] || hit.governorateSlug;
      } else if (level === 'city') {
        key = `city:${hit.citySlug}`;
        labelAr = hit.locationNamesAr[1] || hit.locationNamesAr[0] || hit.citySlug;
        labelEn = hit.locationNamesEn[1] || hit.locationNamesEn[0] || hit.citySlug;
      } else {
        key = `district:${hit.districtSlug || hit.citySlug}`;
        labelAr = hit.locationNamesAr[2] || hit.locationNamesAr[1] || hit.citySlug;
        labelEn = hit.locationNamesEn[2] || hit.locationNamesEn[1] || hit.citySlug;
      }
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          latSum: hit.geo.lat,
          lngSum: hit.geo.lng,
          count: 1,
          minPrice: hit.priceEgp,
          maxPrice: hit.priceEgp,
          labelAr,
          labelEn,
        });
      } else {
        existing.latSum += hit.geo.lat;
        existing.lngSum += hit.geo.lng;
        existing.count += 1;
        existing.minPrice = Math.min(existing.minPrice, hit.priceEgp);
        existing.maxPrice = Math.max(existing.maxPrice, hit.priceEgp);
      }
    });

    const clusters = [...groups.entries()].map(([id, agg]) => ({
      id,
      type: /** @type {const} */ ('cluster'),
      count: agg.count,
      lat: Math.round((agg.latSum / agg.count) * 10000) / 10000,
      lng: Math.round((agg.lngSum / agg.count) * 10000) / 10000,
      labelAr: agg.labelAr,
      labelEn: agg.labelEn,
      minPriceEgp: agg.minPrice,
      maxPriceEgp: agg.maxPrice,
      refCode: null,
      slug: null,
      purpose: null,
      rentPeriod: null,
      locationPrecision: /** @type {const} */ ('AREA_ONLY'),
    }));
    return {zoom, level, clusters, total: count,
      engine: /** @type {const} */ ('postgres_fallback'), cached: false};
  }

  /**
   * Authoritative public property detail lookup (0ms consistency — reads live truth from
   * PropertySearchSource, NEVER Meilisearch).
   * - DRAFT / PENDING_REVIEW / CHANGES_REQUESTED / REJECTED / SUSPENDED → 404 Not Found
   * - ARCHIVED / EXPIRED → 410 Gone
   * - SOLD / RENTED / PUBLISHED → returns property + status + similar published listings
   * @param {string} refCode
   */
  async getPublicPropertyDetail(refCode) {
    const live = await this.source.getLivePropertyState(refCode);
    if (!live) throw new NotFoundException();
    if (live.status === 'DRAFT' || live.status === 'PENDING_REVIEW' || live.status === 'CHANGES_REQUESTED' || live.status === 'REJECTED' || live.status === 'SUSPENDED') {
      throw new NotFoundException();
    }
    if (live.status === 'ARCHIVED' || live.status === 'EXPIRED') {
      throw new GoneException();
    }

    const doc = buildMeilisearchDocument({...live, status: 'PUBLISHED'});
    const property = mapMeiliHitToPublic(doc);

    const similarRes = await this.searchProperties({
      purpose: property.purpose,
      category: property.categorySlug,
      city: property.citySlug,
      sort: 'featured',
      page: 1,
      limit: 5,
    });
    const similar = similarRes.items.filter(item => item.refCode !== property.refCode).slice(0, 4);

    const body = publicPropertyDetailResponse.parse({
      property,
      status: live.status,
      similar,
    });
    return {body, exactArea: doc.areaSqm};
  }

  /**
   * Returns paginated published properties & indexable location combinations (count >= 3)
   * for XML sitemaps (Master Plan Section 15.2).
   * @param {number} page
   * @param {number} pageSize
   */
  async getSitemapEntries(page = 1, pageSize = 10000) {

    const safePage = Math.max(1, page);
    const safePageSize = Math.min(10000, Math.max(1, pageSize));
    const offset = (safePage - 1) * safePageSize;

    if (this.source.mode!=='fixture') {
      const fixtures=this.source.shouldIncludeFixtures() ? [...this.source.fixtures.values()]
        .filter(item=>item.status==='PUBLISHED').map(item=>({
          ref:item.refCode,slug:item.slug,created_at:new Date(item.publishedAt*1000).toISOString(),
          purpose:item.purpose.toLowerCase(),category:item.categorySlug,gov:item.governorateSlug,
          city:item.citySlug,district:item.districtSlug,
        })) : [];
      const {rows:[result]}=await this.source.pool.query(`
        WITH live AS MATERIALIZED (
          SELECT p.id,p.ref,lower(p.ref) slug,p.created_at,lower(p.purpose::text) purpose,c.slug category,
            g.slug gov,ct.slug city,d.slug district
          FROM properties p JOIN users u ON u.id=p.owner_id
          JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id
          JOIN categories c ON c.id=p.category_id
          JOIN governorates g ON g.id=(r.public_location#>>'{areaIds,0}')::int
          JOIN cities ct ON ct.id=(r.public_location#>>'{areaIds,1}')::int
          LEFT JOIN compounds co ON co.id=(r.content#>>'{location,compoundId}')::int
          LEFT JOIN districts d ON d.id=COALESCE((r.content#>>'{location,districtId}')::int,co.district_id,
            CASE WHEN co.id IS NULL THEN (r.public_location#>>'{areaIds,2}')::int END)
          WHERE ${publicPropertyEligibility}
        ), eligible AS (
          SELECT * FROM live
          UNION ALL
          SELECT NULL::uuid,fixture.* FROM jsonb_to_recordset($3::jsonb)
            fixture(ref text,slug text,created_at timestamptz,purpose text,category text,gov text,city text,district text)
          WHERE NOT EXISTS (SELECT 1 FROM live WHERE live.ref=fixture.ref)
        ), locations AS (
          SELECT purpose,category AS "categorySlug",path AS "locationPath",count(*) AS count
          FROM eligible CROSS JOIN LATERAL unnest(ARRAY[gov,gov||'/'||city,gov||'/'||city||'/'||district]) path
          WHERE path IS NOT NULL GROUP BY purpose,category,path HAVING count(*)>=3
        ), entries AS (
          SELECT ref AS "refCode",slug,created_at AS "updatedAt" FROM eligible ORDER BY id,ref LIMIT $1 OFFSET $2
        )
        SELECT count(*)::int AS "totalProperties",
          COALESCE((SELECT json_agg(entries) FROM entries),'[]') properties,
          COALESCE((SELECT json_agg(locations ORDER BY count DESC) FROM locations),'[]') locations FROM eligible
      `,[safePageSize,offset,JSON.stringify(fixtures)]);
      return sitemapEntriesResponse.parse({...result,page:safePage,pageSize:safePageSize,
        properties:result.properties.map((/** @type {{updatedAt:string}} */ item)=>({...item,updatedAt:new Date(item.updatedAt).toISOString()}))});
    }
    const published=await this.source.listPublishedForIndexing();
    const properties = published.slice(offset, offset + safePageSize).map(row => ({
      refCode: String(row.refCode),
      slug: String(row.slug),
      updatedAt: new Date(Number(row.publishedAt || Date.now() / 1000) * 1000).toISOString(),
    }));

    /** @type {Map<string, {purpose: 'rent' | 'sale', categorySlug: string, locationPath: string, count: number}>} */
    const locationCounts = new Map();
    for (const row of published) {
      const purpose = row.purpose === 'RENT' ? 'rent' : 'sale';
      const paths = [
        row.governorateSlug,
        `${row.governorateSlug}/${row.citySlug}`,
        ...(row.districtSlug ? [`${row.governorateSlug}/${row.citySlug}/${row.districtSlug}`] : []),
      ];
      for (const locationPath of paths) {
        const key = `${purpose}:${row.categorySlug}:${locationPath}`;
        const existing = locationCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          locationCounts.set(key, {purpose, categorySlug: row.categorySlug, locationPath, count: 1});
        }
      }
    }

    const locations = [...locationCounts.values()]
      .filter(entry => entry.count >= 3)
      .sort((a, b) => b.count - a.count);

    return sitemapEntriesResponse.parse({
      properties,
      locations,
      totalProperties: published.length,
      page: safePage,
      pageSize: safePageSize,
    });
  }

  /**
   * Admin zero-downtime rebuild of the Meilisearch index.
   */
  async adminReindex() {
    const result = await this.indexer.rebuildIndex();
    return adminReindexResponse.parse(result);
  }

  async onModuleDestroy() {
    await this.cache.close();
    await this.source.close();
  }
}
