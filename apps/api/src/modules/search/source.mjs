import {AsyncLocalStorage} from 'node:async_hooks';
import {listingProjection,publicPropertyEligibility} from '../../listing-sql.mjs';
import {createPool,transact} from '../../database.mjs';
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
 * Tests one discovery document with the same filters used by fallback search.
 * @param {Record<string, any>} query
 */
export function discoveryMatcher(query) {
  const priceField = resolvePriceField(query);
  const normalizedQ = query.q ? normalizeArabicText(query.q) : '';
  const tokens = normalizedQ ? normalizedQ.split(/\s+/).filter(Boolean) : [];
  const bbox = query.bbox ? parseBbox(query.bbox) : null;

  return (/** @type {ReturnType<typeof buildMeilisearchDocument>} */ doc) => {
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
  };
}

/**
 * Phase 2/3 Data Source Adapter.
 * Auto-detects whether Phase 2's PostgreSQL tables (`properties`, `property_revisions`, `outbox_events`)
 * exist; until Phase 2 merges, operates cleanly on isolated fixtures while exposing the exact same
 * source-of-truth contract for SearchIndexer, fallback search, and live detail status checks.
 */
export class PropertySearchSource {
  /** @param {{pool?: import('pg').Pool, mode?: 'auto' | 'postgres' | 'fixture'}} [options] */
  constructor(options = {}) {
    this.pool = options.pool || createPool();
    this.ownsPool = !options.pool;
    /** @type {AsyncLocalStorage<import('pg').PoolClient>} */
    this.txStorage = new AsyncLocalStorage();
    this.mode = process.env.NODE_ENV === 'production' ? 'postgres' : options.mode || /** @type {'auto' | 'postgres' | 'fixture'} */ (process.env.SEARCH_SOURCE_MODE || 'auto');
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

  /**
   * Returns the active transactional client if inside writeIndex/outbox, else the pool (prevents self-deadlock).
   * @param {import('pg').Pool | import('pg').PoolClient} [override]
   */
  db(override) {
    return override || this.txStorage.getStore() || this.pool;
  }

  /**
   * Returns whether Phase 2 PostgreSQL tables (`properties`, `property_revisions`, `outbox_events`) exist.
   * @param {import('pg').Pool | import('pg').PoolClient} [client]
   */
  async hasPostgresSchema(client) {
    if (this.mode === 'fixture') return false;
    if (this.mode === 'postgres') return true;
    {
      const {rows} = await this.db(client).query(
        `SELECT COUNT(*)::int AS cnt FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN ('properties', 'property_revisions', 'outbox_events')`,
      );
      return Number(rows[0]?.cnt ?? 0) === 3;
    }
  }

  /**
   * In production, local development, or explicit `postgres` mode, PostgreSQL is the sole
   * source of truth so every discovered listing supports live detail, contact reveal,
   * viewing requests, and favorites consistently.
   * In automated test runs (`auto` outside production/development), real Postgres rows are
   * merged with isolated Phase 3 fixtures (Postgres wins on refCode collision) so concurrent
   * Phase 2 and Phase 3 test suites never starve each other.
   */
  shouldIncludeFixtures() {
    if (this.mode === 'fixture') return true;
    if (this.mode === 'postgres') return false;
    if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'development') return false;
    if ((process.env.MAKANI_ENV || '').toLowerCase() === 'development') return false;
    return true;
  }

  /**
   * Resolves Phase 2 `public_location.areaIds` ([govId, cityId, optionalDistrictId, optionalCompoundId])
   * into slugs, Arabic/English names, and same-entity aliases from PostgreSQL reference tables.
   * @param {Record<string,any>} row
   */
  resolveAreaHierarchy(row) {
    const gov=row.gov?.id ? row.gov : null, city=row.city?.id ? row.city : null;
    const district=row.district?.id ? row.district : null, compound=row.compound?.id ? row.compound : null;
    const [govId=1,cityId=17]=row.publicLocation?.areaIds ?? [];
    const chain = [gov, city, district, compound].filter(Boolean);
    return {
      governorateId: gov?.id ?? govId,
      governorateSlug: gov?.slug ?? 'cairo',
      cityId: city?.id ?? cityId,
      citySlug: city?.slug ?? 'new-cairo',
      districtId: district?.id ?? null,
      districtSlug: district?.slug ?? null,
      compoundId: compound?.id ?? null,
      compoundSlug: compound?.slug ?? null,
      locationNamesAr: chain.map(r => r.name_ar),
      locationNamesEn: chain.map(r => r.name_en),
      locationAliases: row.aliases ?? [],
    };
  }

  /**
   * Maps a Phase 2 PostgreSQL row (`properties` + `property_revisions` + `revision_media` + `categories`)
   * into the normalized search record shape aligned with `specs/003-property-lifecycle/contracts/README.md`.
   * @param {Record<string, any>} row
   */
  mapPostgresRow(row) {
    const content = (row.content && typeof row.content === 'object') ? row.content : {};
    const attrs = (content.attributes && typeof content.attributes === 'object') ? content.attributes : {};
    const pubLoc = (row.publicLocation && typeof row.publicLocation === 'object') ? row.publicLocation : {};
    const area = this.resolveAreaHierarchy(row);
    const point = pubLoc.point && typeof pubLoc.point.lat === 'number' && typeof pubLoc.point.lng === 'number'
      ? {lat: pubLoc.point.lat, lng: pubLoc.point.lng}
      : null;

    const images = Array.isArray(row.images) ? row.images : [];
    const galleryUrls = images.map((/** @type {{id: string}} */ img) => `/listing-media/${img.id}/lg`);
    const coverUrl = images[0]?.id ? `/listing-media/${images[0].id}/md` : null;

    const titleAr = String(content.title || content.titleAr || row.refCode);
    const titleEn = content.titleEn ? String(content.titleEn) : null;
    const descriptionAr = String(content.description || content.descriptionAr || '');
    const descriptionEn = content.descriptionEn ? String(content.descriptionEn) : null;

    const rawPrice = Number(row.priceEgp ?? content.priceEgp ?? 0);
    const publicStatus = ['PUBLISHED', 'SOLD', 'RENTED'].includes(row.status);
    const effectiveStatus = publicStatus && row.ownerUnavailable ? 'ARCHIVED'
      : row.isEligible === false && row.status === 'PUBLISHED' ? 'EXPIRED' : String(row.status);

    return {
      id: String(row.id),
      refCode: String(row.refCode),
      slug: String(row.refCode).toLowerCase(),
      revisionId: String(row.revisionId || row.id),
      stateVersion: Number(row.stateVersion ?? 1),
      status: effectiveStatus,
      purpose: String(row.purpose),
      categoryId: Number(row.categoryId),
      categorySlug: String(row.categorySlug || 'apartments'),
      categoryNameAr: String(row.categoryNameAr || 'عقارات'),
      categoryNameEn: String(row.categoryNameEn || 'Properties'),
      titleAr,
      titleEn,
      descriptionAr,
      descriptionEn,
      priceEgp: rawPrice,
      rentPeriod: row.rentPeriod ?? content.rentPeriod ?? null,
      rentContract: attrs.rentContract ?? content.rentContract ?? null,
      isSeasonal: Boolean(attrs.isSeasonal ?? content.isSeasonal ?? false),
      furnishing: attrs.furnishing ?? content.furnishing ?? null,
      areaSqm: Number(attrs.areaSqm ?? content.areaSqm ?? 100),
      bedrooms: attrs.bedrooms != null ? Number(attrs.bedrooms) : (content.bedrooms != null ? Number(content.bedrooms) : null),
      bathrooms: attrs.bathrooms != null ? Number(attrs.bathrooms) : (content.bathrooms != null ? Number(content.bathrooms) : null),
      finishingType: attrs.finishingType ?? content.finishingType ?? null,
      salePayment: Array.isArray(attrs.salePayment)
        ? attrs.salePayment
        : (Array.isArray(content.salePayment) ? content.salePayment : (content.payment ? [String(content.payment)] : [])),
      amenityIds: Array.isArray(attrs.amenityIds)
        ? attrs.amenityIds.map(Number)
        : (Array.isArray(content.amenities) ? content.amenities.map(Number) : (Array.isArray(content.amenityIds) ? content.amenityIds.map(Number) : [])),
      ...area,
      locationPrecision: String(pubLoc.precision || 'AREA_ONLY'),
      locationPublic: point,
      isFeatured: Boolean(row.isFeatured),
      featuredRank: row.isFeatured ? 1 : 0,
      publishedAt: Number(row.publishedAt ?? Math.floor(Date.now() / 1000)),
      coverUrl,
      galleryUrls,
      mediaCount: images.length,
      listerType: String(row.listerType || 'OWNER'),
      isVerifiedLister: Boolean(row.isVerifiedLister ?? false),
    };
  }

  /**
   * Returns all currently eligible PUBLISHED property records for indexing or reconciliation.
   * Enforces: status='PUBLISHED', expires_at > now, revision='APPROVED', owner ACTIVE.
   */
  async listPublishedForIndexing() {
    const available=await this.hasPostgresSchema();
    if (this.mode !== 'fixture' && !available) throw new Error('Search source unavailable');
    /** @type {Record<string, any>[]} */
    const pgRows = available ? await this.queryPostgresPublished() : [];
    if (!this.shouldIncludeFixtures()) return pgRows;

    const seenRefs = new Set(pgRows.map(r => String(r.refCode).toUpperCase()));
    const fixtureRows = [...this.fixtures.values()]
      .filter(row => row.status === 'PUBLISHED' && !seenRefs.has(String(row.refCode).toUpperCase()))
      .map(row => structuredClone(row));
    return [...pgRows, ...fixtureRows];
  }

  /**
   * Loads the authoritative live state for a property by id or refCode.
   * Used by SearchIndexer (never trusting outbox payload) and by detail route (0ms consistency).
   * @param {string} idOrRef
   * @param {import('pg').Pool | import('pg').PoolClient} [client]
   */
  async getLivePropertyState(idOrRef, client) {
    if (await this.hasPostgresSchema(client)) {
      const rows = await this.queryPostgresByIdOrRef(idOrRef, client);
      if (rows[0]) return rows[0];
    }
    if (!this.shouldIncludeFixtures()) return null;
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
   * Phase 2 PostgreSQL live query aligned 100% with Phase 2's frozen publication contract.
   *
   * @param {Record<string, any>} [filters]
   * @param {{after: string | null, limit: number}} [batch]
   * @param {import('pg').Pool | import('pg').PoolClient} [client]
   */
  async queryPostgresPublished(filters = {}, batch, client) {
    const {rows} = await this.db(client).query(`
      ${listingProjection}
      WHERE ${publicPropertyEligibility}
        AND ($1::uuid IS NULL OR p.id > $1)
        AND ($7::int IS NULL OR g.id=$7) AND ($8::int IS NULL OR ct.id=$8)
        AND ($9::int IS NULL OR d.id=$9) AND ($10::int IS NULL OR co.id=$10)
        AND ($11::text IS NULL OR g.slug=$11) AND ($12::text IS NULL OR ct.slug=$12)
        AND ($13::text IS NULL OR d.slug=$13) AND ($14::text IS NULL OR co.slug=$14)
        AND ($2::listing_purpose IS NULL OR p.purpose = $2)
        AND ($3::text IS NULL OR c.slug = $3)
        AND ($4::int IS NULL OR p.category_id = $4)
        AND ($5::text IS NULL OR COALESCE(r.rent_period::text, r.content->>'rentPeriod') = $5)
      ORDER BY p.id LIMIT $6
    `, [batch?.after ?? null, filters.purpose ?? null, filters.category ?? null,
      filters.categoryId ?? null, filters.rentPeriod ?? null, batch?.limit ?? null,
      filters.governorateId,filters.cityId,filters.districtId,filters.compoundId,
      filters.gov,filters.city,filters.district,filters.compound]);
    return rows.map(row => this.mapPostgresRow(row));
  }

  /** @param {string} idOrRef @param {import('pg').Pool | import('pg').PoolClient} [client] */
  async queryPostgresByIdOrRef(idOrRef, client) {
    const {rows} = await this.db(client).query(`
      ${listingProjection}
      WHERE ${/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(idOrRef) ? 'p.id = $1::uuid' : 'p.ref = upper($1)'}
      LIMIT 1
    `, [idOrRef]);
    return rows.map(row => this.mapPostgresRow(row));
  }

  /**
   * Claims Phase 3 outbox events independently of Phase 2's `processed_at` column
   * (per `specs/003-property-lifecycle/contracts/README.md`).
   * Prioritizes `property.hidden` (HIGH) before `property.published` / `property.updated` (NORMAL).
   * @param {number} limit
   * @param {(event: Record<string, any>) => Promise<void>} processEvent
   */
  async processOutboxEvents(limit, processEvent) {
    if (await this.hasPostgresSchema()) {
      let count = 0;
      while (count < limit && await this.processPostgresOutboxEvent(processEvent)) count++;
      return count;
    }
    const events = this.memoryOutbox
      .filter(ev => ev.processedAt === null)
      .sort((a, b) => {
        const pa = a.priority === 'HIGH' ? 0 : 1;
        const pb = b.priority === 'HIGH' ? 0 : 1;
        return pa !== pb ? pa - pb : a.createdAt - b.createdAt;
      })
      .slice(0, limit);
    for (const event of events) {
      await processEvent(event);
      event.processedAt = Date.now();
    }
    return events.length;
  }

  /** @param {(event: Record<string, any>) => Promise<void>} processEvent */
  async processPostgresOutboxEvent(processEvent) {
    return transact(this.pool, async db => {
      // Serialize index writes across workers so older writes cannot land after newer ones.
      const {rows: [lock]} = await db.query("SELECT pg_try_advisory_xact_lock(hashtextextended('makani.search.index.outbox',0)) AS locked");
      if (!lock.locked) return false;
      const {rows: [event]} = await db.query(`
        SELECT o.id, o.aggregate_id AS "propertyId", o.event AS "eventType",
               COALESCE((o.payload->>'version')::int, 0) AS "stateVersion"
        FROM outbox_events o
        WHERE o.event IN ('property.published', 'property.updated', 'property.hidden', 'feature_placement.changed', 'property.owner_banned', 'property.owner_changed')
          AND NOT EXISTS (SELECT 1 FROM search_index_receipts r WHERE r.event_id = o.id)
        ORDER BY CASE WHEN o.event = 'property.hidden' THEN 0 ELSE 1 END, o.created_at, o.id
        LIMIT 1
        FOR UPDATE OF o SKIP LOCKED
      `);
      if (event) {
        await this.txStorage.run(db, () => processEvent(event));
        await db.query('INSERT INTO search_index_receipts(event_id) VALUES ($1)', [event.id]);
      }
      return Boolean(event);
    });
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
  async filterPublishedDocs(query, visit = /** @type {((doc: ReturnType<typeof buildMeilisearchDocument>)=>void)|undefined} */ (undefined)) {
    let count=0;
    const priceField = resolvePriceField(query);
    const matches = discoveryMatcher(query);
    /** @type {ReturnType<typeof buildMeilisearchDocument>[]} */
    const filtered = [];
    /** @param {ReturnType<typeof buildMeilisearchDocument>} a @param {ReturnType<typeof buildMeilisearchDocument>} b */
    const compare=(a,b)=> {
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
    };


    /** @param {ReturnType<typeof buildMeilisearchDocument>} doc */
    function accept(doc) {
      count++;
      if (visit) { visit(doc); return; }
      filtered.push(doc);
      if (filtered.length>=1250) { filtered.sort(compare); filtered.length=1000; }
    }
    const includeFixtures = this.shouldIncludeFixtures();
    const hasPostgres = await this.hasPostgresSchema();
    if (hasPostgres) {
      let after = null;
      const limit = 250;
      for (;;) {
        const rows = await this.queryPostgresPublished(query, {after, limit});
        for (const row of rows) {
          const doc = buildMeilisearchDocument(row);
          if (matches(doc)) accept(doc);
        }
        if (rows.length < limit) break;
        after = String(rows.at(-1)?.id);
      }
    }
    if (includeFixtures) {
      const candidates = [...this.fixtures.values()].filter(row => row.status === 'PUBLISHED')
        .map(buildMeilisearchDocument).filter(matches);
      const {rows} = hasPostgres && candidates.length ? await this.pool.query(`
        SELECT upper(p.ref) AS ref FROM properties p
        JOIN users u ON u.id = p.owner_id
        JOIN property_revisions r ON r.id = p.live_revision_id AND r.property_id = p.id
        WHERE upper(p.ref) = ANY($1::text[]) AND p.status = 'PUBLISHED'
          AND p.expires_at > statement_timestamp() AND r.state = 'APPROVED'
          AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
      `, [candidates.map(doc => doc.refCode.toUpperCase())]) : {rows: []};
      const refs = new Set(rows.map(row => row.ref));
      for (const doc of candidates) {
        if (!refs.has(doc.refCode.toUpperCase())) accept(doc);
      }
    }

    filtered.sort(compare);
    return {docs: filtered.slice(0,1000), priceField,count};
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
    const fields=['purpose','categorySlug','governorateSlug','citySlug','districtSlug','furnishing','rentPeriod','finishingType','bedrooms'];
    const maps=fields.map(()=>new Map());
    const {count}=await this.filterPublishedDocs(query,doc=>{
      fields.forEach((field,i)=>{
        const value=/** @type {Record<string,unknown>} */(doc)[field];
        if(value==null || value==='') return;
        const key=String(value);
        maps[i].set(key,(maps[i].get(key)??0)+1);
      });
    });
    const buckets=maps.map(map=>[...map].map(([value,count])=>({value,count})).sort((a,b)=>b.count-a.count));
    return {
      total: count,
      engine: /** @type {const} */ ('postgres_fallback'),
      cached: false,
      facets: {
        purpose: buckets[0],
        categorySlug: buckets[1],
        governorateSlug: buckets[2],
        citySlug: buckets[3],
        districtSlug: buckets[4],
        furnishing: buckets[5],
        rentPeriod: buckets[6],
        finishingType: buckets[7],
        bedrooms: buckets[8],
      },
    };
  }

  /** @template T @param {()=>Promise<T>} work */
  async writeIndex(work) {
    if (this.mode === 'fixture') return work();
    return transact(this.pool, async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended('makani.search.index.outbox',0))");
      return this.txStorage.run(db, work);
    });
  }

  async close() {
    if (this.ownsPool) {
      await this.pool.end().catch(() => {});
    }
  }
}
