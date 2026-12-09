import pg from 'pg';
import {
  GENERAL_SEARCH_SYNONYMS,
  normalizeArabicText,
} from '@makani/validation';
import {buildMeilisearchDocument, mapMeiliHitToPublic} from './meilisearch.mjs';
import {createIsolatedSearchFixtures} from './fixtures.mjs';

/**
 * Haversine distance in kilometers between two WGS84 points.
 * @param {number} lat1 @param {number} lng1 @param {number} lat2 @param {number} lng2
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (/** @type {number} */ d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Parses bbox "minLng,minLat,maxLng,maxLat".
 * @param {string} bbox
 */
export function parseBbox(bbox) {
  const [minLng, minLat, maxLng, maxLat] = bbox.split(',').map(Number);
  return {minLng, minLat, maxLng, maxLat};
}

/**
 * Expands a single normalized token using general real-estate synonyms only.
 * @param {string} token
 */
function expandTokenSynonyms(token) {
  const group = new Set([token]);
  const direct = /** @type {Record<string, string[]>} */ (GENERAL_SEARCH_SYNONYMS)[token];
  if (Array.isArray(direct)) {
    for (const syn of direct) group.add(normalizeArabicText(syn));
  }
  return [...group];
}

/**
 * Determines which price field to use for filtering/sorting (Master Plan Section 12.3).
 * @param {{purpose?: string, rentPeriod?: string}} query
 * @returns {'priceEgp' | 'monthlyEquivalentEgp'}
 */
export function resolvePriceField(query) {
  if (query.rentPeriod) return 'priceEgp';
  if (query.purpose === 'SALE') return 'priceEgp';
  return 'monthlyEquivalentEgp';
}

/**
 * Phase 2/3 Data Source Adapter.
 * Auto-detects whether Phase 2's PostgreSQL tables (`properties`, `property_revisions`, `outbox_events`)
 * exist; until Phase 2 merges, operates cleanly on isolated fixtures while exposing the exact same
 * source-of-truth contract for SearchIndexer, fallback search, and live detail status checks.
 */
export class PropertySearchSource {
  /** @param {{pool?: pg.Pool, mode?: 'auto' | 'postgres' | 'fixture'}} [options] */
  constructor(options = {}) {
    this.pool = options.pool || new pg.Pool({
      connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
      statement_timeout: 5000,
    });
    this.ownsPool = !options.pool;
    this.mode = options.mode || /** @type {'auto' | 'postgres' | 'fixture'} */ (process.env.SEARCH_SOURCE_MODE || 'auto');
    /** @type {boolean | null} */
    this.hasPhase2Tables = null;

    /** @type {Map<string, Record<string, any>>} */
    this.fixtures = new Map();
    for (const item of createIsolatedSearchFixtures()) {
      this.fixtures.set(item.id, structuredClone(item));
    }
    /** @type {Array<{id: string, propertyId: string, eventType: string, priority: 'HIGH' | 'NORMAL', stateVersion: number, createdAt: number, processedAt: number | null}>} */
    this.memoryOutbox = [];
  }

  async detectPhase2Tables() {
    if (this.mode === 'fixture') return false;
    if (this.mode === 'postgres') return true;
    try {
      const {rows} = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN ('properties', 'property_revisions', 'outbox_events')`,
      );
      if (Number(rows[0]?.cnt ?? 0) !== 3) return false;
      const countRes = await this.pool.query("SELECT COUNT(*)::int AS cnt FROM properties WHERE status = 'PUBLISHED'");
      return Number(countRes.rows[0]?.cnt ?? 0) > 0;
    } catch {
      return false;
    }
  }

  /**
   * Maps a Phase 2 PostgreSQL row (`properties` + `property_revisions` + `property_publication`)
   * into the normalized search record shape.
   * @param {Record<string, any>} row
   */
  mapPostgresRow(row) {
    const content = (row.content && typeof row.content === 'object') ? row.content : {};
    const pubLoc = (row.publicLocation && typeof row.publicLocation === 'object') ? row.publicLocation : null;
    const projection = (row.projection && typeof row.projection === 'object') ? row.projection : {};

    const lat = pubLoc?.latitude ?? pubLoc?.lat ?? projection?.locationPublic?.lat ?? null;
    const lng = pubLoc?.longitude ?? pubLoc?.lng ?? projection?.locationPublic?.lng ?? null;

    return {
      id: String(row.id),
      refCode: String(row.refCode),
      slug: String(content.slug || projection.slug || String(row.refCode).toLowerCase()),
      revisionId: String(row.revisionId || row.id),
      stateVersion: Number(row.stateVersion ?? 1),
      status: String(row.status),
      purpose: String(row.purpose),
      categoryId: Number(row.categoryId),
      categorySlug: String(row.categorySlug || 'apartments'),
      categoryNameAr: String(row.categoryNameAr || 'عقارات'),
      categoryNameEn: String(row.categoryNameEn || 'Properties'),
      titleAr: String(content.titleAr || content.title_ar || projection.titleAr || row.refCode),
      titleEn: content.titleEn || content.title_en || projection.titleEn || null,
      descriptionAr: String(content.descriptionAr || content.description_ar || projection.descriptionAr || ''),
      descriptionEn: content.descriptionEn || content.description_en || projection.descriptionEn || null,
      priceEgp: Number(row.priceEgp ?? content.priceEgp ?? 0),
      rentPeriod: content.rentPeriod ?? content.rent_period ?? null,
      rentContract: content.rentContract ?? content.rent_contract ?? null,
      isSeasonal: Boolean(content.isSeasonal ?? content.is_seasonal ?? false),
      furnishing: content.furnishing ?? null,
      areaSqm: Math.max(1, Number(content.areaSqm ?? content.area_sqm ?? 100)),
      bedrooms: content.bedrooms != null ? Number(content.bedrooms) : null,
      bathrooms: content.bathrooms != null ? Number(content.bathrooms) : null,
      finishingType: content.finishingType ?? content.finishing_type ?? null,
      salePayment: Array.isArray(content.salePayment) ? content.salePayment : [],
      amenityIds: Array.isArray(content.amenityIds) ? content.amenityIds.map(Number) : [],
      governorateId: Number(content.governorateId ?? pubLoc?.governorateId ?? 1),
      governorateSlug: String(pubLoc?.governorateSlug || content.governorateSlug || 'cairo'),
      cityId: Number(content.cityId ?? pubLoc?.cityId ?? 17),
      citySlug: String(pubLoc?.citySlug || content.citySlug || 'new-cairo'),
      districtId: content.districtId != null ? Number(content.districtId) : (pubLoc?.districtId ?? null),
      districtSlug: pubLoc?.districtSlug || content.districtSlug || null,
      compoundId: content.compoundId != null ? Number(content.compoundId) : (pubLoc?.compoundId ?? null),
      compoundSlug: pubLoc?.compoundSlug || content.compoundSlug || null,
      locationNamesAr: Array.isArray(pubLoc?.namesAr) ? pubLoc.namesAr : (Array.isArray(projection.locationNamesAr) ? projection.locationNamesAr : []),
      locationNamesEn: Array.isArray(pubLoc?.namesEn) ? pubLoc.namesEn : (Array.isArray(projection.locationNamesEn) ? projection.locationNamesEn : []),
      locationAliases: Array.isArray(pubLoc?.aliases) ? pubLoc.aliases : (Array.isArray(projection.locationAliases) ? projection.locationAliases : []),
      locationPrecision: String(pubLoc?.precision || content.locationPrecision || 'APPROXIMATE'),
      locationPublic: (typeof lat === 'number' && typeof lng === 'number') ? {lat, lng} : null,
      isFeatured: Boolean(projection.isFeatured ?? false),
      featuredRank: Number(projection.featuredRank ?? 0),
      publishedAt: Number(row.publishedAt ?? Math.floor(Date.now() / 1000)),
      coverUrl: projection.coverUrl ?? null,
      galleryUrls: Array.isArray(projection.galleryUrls) ? projection.galleryUrls : [],
      mediaCount: Number(projection.mediaCount ?? 0),
      listerType: String(row.listerType || 'OWNER'),
      isVerifiedLister: Boolean(row.isVerifiedLister ?? false),
    };
  }

  /**
   * Returns all currently PUBLISHED property records for indexing or reconciliation.
   * Never returns DRAFT, PENDING_REVIEW, REJECTED, SUSPENDED, ARCHIVED, SOLD, RENTED, or EXPIRED.
   */
  async listPublishedForIndexing() {
    if (await this.detectPhase2Tables()) {
      return this.queryPostgresPublished();
    }
    return [...this.fixtures.values()]
      .filter(row => row.status === 'PUBLISHED')
      .map(row => structuredClone(row));
  }

  /**
   * Loads the authoritative live state for a property by id or refCode.
   * Used by SearchIndexer (never trusting outbox payload) and by detail route (0ms consistency).
   * @param {string} idOrRef
   */
  async getLivePropertyState(idOrRef) {
    if (await this.detectPhase2Tables()) {
      const rows = await this.queryPostgresByIdOrRef(idOrRef);
      return rows[0] ?? null;
    }
    const direct = this.fixtures.get(idOrRef);
    if (direct) return structuredClone(direct);
    for (const row of this.fixtures.values()) {
      if (row.refCode.toUpperCase() === idOrRef.toUpperCase()) {
        return structuredClone(row);
      }
    }
    return null;
  }

  /**
   * Phase 2 PostgreSQL live query aligned with Phase 2's actual schema (`properties`, `property_revisions`, `property_publication`, `categories`).
   */
  async queryPostgresPublished() {
    const {rows} = await this.pool.query(`
      SELECT
        p.id, p.ref AS "refCode", p.live_revision_id AS "revisionId",
        p.version AS "stateVersion", p.status, p.purpose, p.category_id AS "categoryId",
        c.slug AS "categorySlug", c.name_ar AS "categoryNameAr", c.name_en AS "categoryNameEn",
        r.content, r.public_location AS "publicLocation", r.price_egp AS "priceEgp",
        pub.projection,
        EXTRACT(EPOCH FROM p.created_at)::bigint AS "publishedAt",
        u.lister_type AS "listerType",
        COALESCE(u.is_verified_badge, false) AS "isVerifiedLister"
      FROM properties p
      JOIN property_revisions r ON r.id = p.live_revision_id
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN property_publication pub ON pub.property_id = p.id
      LEFT JOIN users u ON u.id = p.owner_id
      WHERE p.status = 'PUBLISHED'
    `);
    return rows.map(row => this.mapPostgresRow(row));
  }

  /** @param {string} idOrRef */
  async queryPostgresByIdOrRef(idOrRef) {
    const {rows} = await this.pool.query(`
      SELECT
        p.id, p.ref AS "refCode", p.live_revision_id AS "revisionId",
        p.version AS "stateVersion", p.status, p.purpose, p.category_id AS "categoryId",
        c.slug AS "categorySlug", c.name_ar AS "categoryNameAr", c.name_en AS "categoryNameEn",
        r.content, r.public_location AS "publicLocation", r.price_egp AS "priceEgp",
        pub.projection,
        EXTRACT(EPOCH FROM p.created_at)::bigint AS "publishedAt",
        u.lister_type AS "listerType",
        COALESCE(u.is_verified_badge, false) AS "isVerifiedLister"
      FROM properties p
      LEFT JOIN property_revisions r ON r.id = p.live_revision_id
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN property_publication pub ON pub.property_id = p.id
      LEFT JOIN users u ON u.id = p.owner_id
      WHERE p.id::text = $1 OR upper(p.ref) = upper($1)
      LIMIT 1
    `, [idOrRef]);
    return rows.map(row => this.mapPostgresRow(row));
  }

  /**
   * Claims unprocessed outbox events ordered by HIGH priority before NORMAL.
   * @param {number} [limit]
   */
  async claimOutboxEvents(limit = 100) {
    if (await this.detectPhase2Tables()) {
      const {rows} = await this.pool.query(`
        SELECT id, aggregate_id AS "propertyId", event AS "eventType",
               CASE WHEN event IN ('property.archived', 'property.suspended', 'property.sold', 'property.rented', 'property.withdrawn', 'property.expired')
                 THEN 'HIGH' ELSE 'NORMAL' END AS priority,
               COALESCE((payload->>'version')::int, (payload->>'stateVersion')::int, 0) AS "stateVersion",
               EXTRACT(EPOCH FROM created_at)::bigint AS "createdAt"
        FROM outbox_events
        WHERE processed_at IS NULL
          AND event LIKE 'property.%'
        ORDER BY CASE WHEN event IN ('property.archived', 'property.suspended', 'property.sold', 'property.rented', 'property.withdrawn', 'property.expired')
          THEN 0 ELSE 1 END, created_at ASC
        LIMIT $1
      `, [limit]);
      return rows;
    }
    return this.memoryOutbox
      .filter(ev => ev.processedAt === null)
      .sort((a, b) => {
        const pa = a.priority === 'HIGH' ? 0 : 1;
        const pb = b.priority === 'HIGH' ? 0 : 1;
        return pa !== pb ? pa - pb : a.createdAt - b.createdAt;
      })
      .slice(0, limit);
  }

  /** @param {string[]} ids */
  async markOutboxProcessed(ids) {
    if (!ids.length) return;
    if (await this.detectPhase2Tables()) {
      await this.pool.query('UPDATE outbox_events SET processed_at = now() WHERE id = ANY($1::uuid[])', [ids]);
      return;
    }
    const idSet = new Set(ids);
    const now = Date.now();
    for (const ev of this.memoryOutbox) {
      if (idSet.has(ev.id)) ev.processedAt = now;
    }
  }

  /**
   * Fixture test helper: updates property lifecycle status and appends an outbox event.
   * @param {string} idOrRef
   * @param {'PUBLISHED' | 'ARCHIVED' | 'SUSPENDED' | 'SOLD' | 'RENTED'} status
   * @param {{enqueueEvent?: boolean}} [options]
   */
  mutateFixtureStatus(idOrRef, status, options = {enqueueEvent: true}) {
    let target = this.fixtures.get(idOrRef);
    if (!target) {
      for (const row of this.fixtures.values()) {
        if (row.refCode.toUpperCase() === idOrRef.toUpperCase()) {
          target = row;
          break;
        }
      }
    }
    if (!target) throw new Error(`Fixture property not found: ${idOrRef}`);
    target.status = status;
    target.stateVersion += 1;
    if (options.enqueueEvent !== false) {
      const priority = status === 'PUBLISHED' ? 'NORMAL' : 'HIGH';
      this.enqueueMemoryOutboxEvent({
        propertyId: target.id,
        eventType: status === 'PUBLISHED' ? 'property.published' : `property.${status.toLowerCase()}`,
        priority,
        stateVersion: target.stateVersion,
      });
    }
    return structuredClone(target);
  }

  /**
   * Enqueues an outbox event in fixture mode (used to simulate stale out-of-order events).
   * @param {{propertyId: string, eventType: string, priority?: 'HIGH' | 'NORMAL', stateVersion: number}} event
   */
  enqueueMemoryOutboxEvent(event) {
    this.memoryOutbox.push({
      id: `evt-${this.memoryOutbox.length + 1}-${Date.now()}`,
      propertyId: event.propertyId,
      eventType: event.eventType,
      priority: event.priority || 'NORMAL',
      stateVersion: event.stateVersion,
      createdAt: Date.now(),
      processedAt: null,
    });
  }

  /**
   * Filters published documents strictly according to Master Plan Section 12 rules.
   * Powers PostgreSQL fallback when Meilisearch is unavailable, as well as cluster & facet fallback.
   * @param {Record<string, any>} query
   */
  async filterPublishedDocs(query) {
    const published = await this.listPublishedForIndexing();
    const docs = published.map(record => buildMeilisearchDocument(record));
    const priceField = resolvePriceField(query);

    const normalizedQ = query.q ? normalizeArabicText(query.q) : '';
    const tokens = normalizedQ ? normalizedQ.split(/\s+/).filter(Boolean) : [];
    const bbox = query.bbox ? parseBbox(query.bbox) : null;

    const filtered = docs.filter(doc => {
      if (query.purpose && doc.purpose !== query.purpose) return false;
      if (query.category && doc.categorySlug !== query.category) return false;
      if (query.categoryId && doc.categoryId !== query.categoryId) return false;
      if (query.gov && doc.governorateSlug !== query.gov) return false;
      if (query.governorateId && doc.governorateId !== query.governorateId) return false;
      if (query.city && doc.citySlug !== query.city) return false;
      if (query.cityId && doc.cityId !== query.cityId) return false;
      if (query.district && doc.districtSlug !== query.district) return false;
      if (query.districtId && doc.districtId !== query.districtId) return false;
      if (query.compound && doc.compoundSlug !== query.compound) return false;
      if (query.compoundId && doc.compoundId !== query.compoundId) return false;
      if (query.finishing && doc.finishingType !== query.finishing) return false;
      if (query.furnishing && doc.furnishing !== query.furnishing) return false;
      if (query.rentPeriod && doc.rentPeriod !== query.rentPeriod) return false;
      if (query.rentContract && doc.rentContract !== query.rentContract) return false;
      if (typeof query.isSeasonal === 'boolean' && doc.isSeasonal !== query.isSeasonal) return false;
      if (query.salePayment && !doc.salePayment.includes(query.salePayment)) return false;
      if (query.listerType && doc.listerType !== query.listerType) return false;
      if (typeof query.beds === 'number' && (doc.bedrooms ?? -1) < query.beds) return false;
      if (typeof query.baths === 'number' && (doc.bathrooms ?? -1) < query.baths) return false;
      if (typeof query.areaMin === 'number' && doc.areaSqm < query.areaMin) return false;
      if (typeof query.areaMax === 'number' && doc.areaSqm > query.areaMax) return false;

      if (Array.isArray(query.amenities) && query.amenities.length > 0) {
        for (const amenityId of query.amenities) {
          if (!doc.amenityIds.includes(amenityId)) return false;
        }
      }

      const comparablePrice = priceField === 'monthlyEquivalentEgp'
        ? (doc.monthlyEquivalentEgp ?? doc.priceEgp)
        : doc.priceEgp;
      if (typeof query.priceMin === 'number' && comparablePrice < query.priceMin) return false;
      if (typeof query.priceMax === 'number' && comparablePrice > query.priceMax) return false;

      if (bbox) {
        if (!doc._geo) return false;
        if (doc._geo.lat < bbox.minLat || doc._geo.lat > bbox.maxLat
          || doc._geo.lng < bbox.minLng || doc._geo.lng > bbox.maxLng) {
          return false;
        }
      }

      if (typeof query.lat === 'number' && typeof query.lng === 'number' && typeof query.radiusKm === 'number') {
        if (!doc._geo) return false;
        if (haversineKm(query.lat, query.lng, doc._geo.lat, doc._geo.lng) > query.radiusKm) {
          return false;
        }
      }

      if (tokens.length > 0) {
        const haystack = `${doc.searchText} ${doc.refCode.toLowerCase()}`;
        for (const token of tokens) {
          const candidates = expandTokenSynonyms(token);
          if (!candidates.some(candidate => haystack.includes(candidate))) {
            return false;
          }
        }
      }

      return true;
    });

    filtered.sort((a, b) => {
      const priceA = priceField === 'monthlyEquivalentEgp' ? (a.monthlyEquivalentEgp ?? a.priceEgp) : a.priceEgp;
      const priceB = priceField === 'monthlyEquivalentEgp' ? (b.monthlyEquivalentEgp ?? b.priceEgp) : b.priceEgp;
      switch (query.sort) {
        case 'newest':
          return b.publishedAt - a.publishedAt;
        case 'price_asc':
          return priceA - priceB;
        case 'price_desc':
          return priceB - priceA;
        case 'area_asc':
          return a.areaSqm - b.areaSqm;
        case 'area_desc':
          return b.areaSqm - a.areaSqm;
        case 'nearest':
          if (typeof query.lat === 'number' && typeof query.lng === 'number') {
            const distA = a._geo ? haversineKm(query.lat, query.lng, a._geo.lat, a._geo.lng) : Number.MAX_SAFE_INTEGER;
            const distB = b._geo ? haversineKm(query.lat, query.lng, b._geo.lat, b._geo.lng) : Number.MAX_SAFE_INTEGER;
            return distA - distB;
          }
          return b.publishedAt - a.publishedAt;
        case 'featured':
        default:
          return b.featuredRank !== a.featuredRank
            ? b.featuredRank - a.featuredRank
            : b.publishedAt - a.publishedAt;
      }
    });

    return {docs: filtered, priceField};
  }

  /** @param {Record<string, any>} query */
  async fallbackSearch(query) {
    const started = performance.now();
    const {docs, priceField} = await this.filterPublishedDocs(query);
    const total = Math.min(docs.length, 1000);
    const offset = (query.page - 1) * query.limit;
    const items = docs.slice(offset, offset + query.limit).map(mapMeiliHitToPublic);
    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      priceFieldUsed: priceField,
      engine: /** @type {const} */ ('postgres_fallback'),
      cached: false,
      processingTimeMs: Math.max(0, Math.round((performance.now() - started) * 100) / 100),
    };
  }

  /** @param {Record<string, any>} query */
  async fallbackFacets(query) {
    const {docs} = await this.filterPublishedDocs(query);
    /** @param {(d: Record<string, any>) => string | number | null | undefined} getter */
    const countBy = getter => {
      /** @type {Map<string, number>} */
      const map = new Map();
      for (const d of docs) {
        const val = getter(d);
        if (val === null || val === undefined || val === '') continue;
        const key = String(val);
        map.set(key, (map.get(key) ?? 0) + 1);
      }
      return [...map.entries()]
        .map(([value, count]) => ({value, count}))
        .sort((a, b) => b.count - a.count);
    };

    return {
      total: docs.length,
      engine: /** @type {const} */ ('postgres_fallback'),
      cached: false,
      facets: {
        purpose: countBy(d => d.purpose),
        categorySlug: countBy(d => d.categorySlug),
        governorateSlug: countBy(d => d.governorateSlug),
        citySlug: countBy(d => d.citySlug),
        districtSlug: countBy(d => d.districtSlug),
        furnishing: countBy(d => d.furnishing),
        rentPeriod: countBy(d => d.rentPeriod),
        finishingType: countBy(d => d.finishingType),
        bedrooms: countBy(d => d.bedrooms),
      },
    };
  }

  async close() {
    if (this.ownsPool) {
      await this.pool.end().catch(() => {});
    }
  }
}
