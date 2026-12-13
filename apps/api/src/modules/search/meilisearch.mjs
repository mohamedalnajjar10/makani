import {
  calculateMonthlyEquivalentEgp,
  GENERAL_SEARCH_SYNONYMS,
  normalizeArabicText,
  publicGeoPoint,
} from '@makani/validation';

export const DEFAULT_PROPERTIES_INDEX = process.env.MEILISEARCH_INDEX || 'properties';

export const PROPERTIES_INDEX_SETTINGS = {
  searchableAttributes: [
    'titleAr',
    'titleEn',
    'locationNamesAr',
    'locationNamesEn',
    'locationAliases',
    'searchText',
    'refCode',
  ],
  filterableAttributes: [
    'purpose',
    'categoryId',
    'categorySlug',
    'governorateId',
    'governorateSlug',
    'cityId',
    'citySlug',
    'districtId',
    'districtSlug',
    'compoundId',
    'compoundSlug',
    'priceEgp',
    'monthlyEquivalentEgp',
    'areaSqm',
    'bedrooms',
    'bathrooms',
    'finishingType',
    'furnishing',
    'rentPeriod',
    'rentContract',
    'isSeasonal',
    'salePayment',
    'amenityIds',
    'listerType',
    'isFeatured',
    'locationPrecision',
    '_geo',
  ],
  sortableAttributes: [
    'publishedAt',
    'priceEgp',
    'monthlyEquivalentEgp',
    'areaSqm',
    'pricePerSqm',
    'featuredRank',
    '_geo',
  ],
  rankingRules: [
    'words',
    'typo',
    'proximity',
    'attribute',
    'sort',
    'featuredRank:desc',
    'exactness',
  ],
  pagination: {maxTotalHits: 1000},
  typoTolerance: {
    enabled: true,
    disableOnAttributes: ['refCode'],
  },
  synonyms: GENERAL_SEARCH_SYNONYMS,
};

/**
 * Builds a privacy-safe Meilisearch document from a live PUBLISHED property record.
 * _geo ALWAYS comes from locationPublic — NEVER locationExact.
 * @param {Record<string, any>} record
 */
export function buildMeilisearchDocument(record) {
  if (record.status !== 'PUBLISHED') {
    throw new Error(`Refusing to index non-published property ${record.id} (status=${record.status})`);
  }

  const locationNamesAr = Array.isArray(record.locationNamesAr) ? record.locationNamesAr : [];
  const locationNamesEn = Array.isArray(record.locationNamesEn) ? record.locationNamesEn : [];
  const locationAliases = Array.isArray(record.locationAliases) ? record.locationAliases : [];
  const purposeTerms = record.purpose === 'RENT' ? 'ايجار للايجار rent' : 'بيع للبيع sale';
  const rawSearchText = [
    record.titleAr,
    record.titleEn,
    record.categoryNameAr,
    record.categoryNameEn,
    purposeTerms,
    record.descriptionAr,
    record.descriptionEn,
    ...locationNamesAr,
    ...locationNamesEn,
    ...locationAliases,
  ].filter(Boolean).join(' ');

  const monthlyEquivalentEgp = record.purpose === 'RENT'
    ? calculateMonthlyEquivalentEgp(record.priceEgp, record.rentPeriod)
    : null;

  const publicGeo = record.locationPublic && typeof record.locationPublic.lat === 'number' && typeof record.locationPublic.lng === 'number'
    ? {lat: record.locationPublic.lat, lng: record.locationPublic.lng}
    : null;

  return {
    id: String(record.id),
    refCode: String(record.refCode),
    slug: String(record.slug),
    revisionId: String(record.revisionId),
    stateVersion: Number(record.stateVersion),
    purpose: record.purpose,
    categoryId: Number(record.categoryId),
    categorySlug: String(record.categorySlug),
    categoryNameAr: String(record.categoryNameAr),
    categoryNameEn: String(record.categoryNameEn),
    titleAr: String(record.titleAr),
    titleEn: record.titleEn ? String(record.titleEn) : null,
    descriptionAr: record.descriptionAr ? String(record.descriptionAr) : '',
    descriptionEn: record.descriptionEn ? String(record.descriptionEn) : null,
    searchText: normalizeArabicText(rawSearchText),
    priceEgp: Number(record.priceEgp),
    rentPeriod: record.rentPeriod ?? null,
    monthlyEquivalentEgp,
    rentContract: record.rentContract ?? null,
    isSeasonal: Boolean(record.isSeasonal),
    furnishing: record.furnishing ?? null,
    areaSqm: Number(record.areaSqm),
    pricePerSqm: Math.round(Number(record.priceEgp) / Math.max(1, Number(record.areaSqm))),
    bedrooms: record.bedrooms ?? null,
    bathrooms: record.bathrooms ?? null,
    finishingType: record.finishingType ?? null,
    salePayment: Array.isArray(record.salePayment) ? record.salePayment : [],
    amenityIds: Array.isArray(record.amenityIds) ? record.amenityIds : [],
    governorateId: Number(record.governorateId),
    governorateSlug: String(record.governorateSlug),
    cityId: Number(record.cityId),
    citySlug: String(record.citySlug),
    districtId: record.districtId != null ? Number(record.districtId) : null,
    districtSlug: record.districtSlug ? String(record.districtSlug) : null,
    compoundId: record.compoundId != null ? Number(record.compoundId) : null,
    compoundSlug: record.compoundSlug ? String(record.compoundSlug) : null,
    locationNamesAr: locationNamesAr.map(String),
    locationNamesEn: locationNamesEn.map(String),
    locationAliases: locationAliases.map(v => normalizeArabicText(String(v))),
    locationPrecision: record.locationPrecision || 'APPROXIMATE',
    ...(publicGeo ? {_geo: publicGeo} : {}),
    isFeatured: Boolean(record.isFeatured),
    featuredRank: Number(record.featuredRank ?? (record.isFeatured ? 1 : 0)),
    publishedAt: Number(record.publishedAt),
    coverUrl: record.coverUrl ?? null,
    galleryUrls: Array.isArray(record.galleryUrls) ? record.galleryUrls : [],
    mediaCount: Number(record.mediaCount ?? 0),
    listerType: record.listerType || 'OWNER',
    isVerifiedLister: Boolean(record.isVerifiedLister),
  };
}

/**
 * Strips Meilisearch-internal fields and maps `_geo` to `geo` for API responses.
 * @param {Record<string, any>} doc
 */
export function mapMeiliHitToPublic(doc) {
  return {
    id: doc.id,
    refCode: doc.refCode,
    slug: doc.slug,
    revisionId: doc.revisionId,
    stateVersion: doc.stateVersion,
    purpose: doc.purpose,
    categoryId: doc.categoryId,
    categorySlug: doc.categorySlug,
    categoryNameAr: doc.categoryNameAr,
    categoryNameEn: doc.categoryNameEn,
    titleAr: doc.titleAr,
    titleEn: doc.titleEn ?? null,
    descriptionAr: doc.descriptionAr ?? '',
    descriptionEn: doc.descriptionEn ?? null,
    priceEgp: doc.priceEgp,
    rentPeriod: doc.rentPeriod ?? null,
    monthlyEquivalentEgp: doc.monthlyEquivalentEgp ?? null,
    rentContract: doc.rentContract ?? null,
    isSeasonal: Boolean(doc.isSeasonal),
    furnishing: doc.furnishing ?? null,
    areaSqm: Math.max(1, Math.round(doc.areaSqm)),
    areaSqmExact: doc.areaSqm,
    pricePerSqm: doc.pricePerSqm,
    bedrooms: doc.bedrooms ?? null,
    bathrooms: doc.bathrooms ?? null,
    finishingType: doc.finishingType ?? null,
    salePayment: doc.salePayment ?? [],
    amenityIds: doc.amenityIds ?? [],
    governorateId: doc.governorateId,
    governorateSlug: doc.governorateSlug,
    cityId: doc.cityId,
    citySlug: doc.citySlug,
    districtId: doc.districtId ?? null,
    districtSlug: doc.districtSlug ?? null,
    compoundId: doc.compoundId ?? null,
    compoundSlug: doc.compoundSlug ?? null,
    locationNamesAr: doc.locationNamesAr ?? [],
    locationNamesEn: doc.locationNamesEn ?? [],
    locationPrecision: doc.locationPrecision || 'APPROXIMATE',
    geo: publicGeoPoint.safeParse(doc._geo).data ?? null,
    isFeatured: Boolean(doc.isFeatured),
    featuredRank: doc.featuredRank ?? 0,
    publishedAt: doc.publishedAt,
    coverUrl: doc.coverUrl ?? null,
    galleryUrls: doc.galleryUrls ?? [],
    mediaCount: doc.mediaCount ?? 0,
    listerType: doc.listerType || 'OWNER',
    isVerifiedLister: Boolean(doc.isVerifiedLister),
  };
}

export class MeilisearchClient {
  /**
   * @param {{url?: string, apiKey?: string, indexName?: string, timeoutMs?: number}} [options]
   */
  constructor(options = {}) {
    this.url = (options.url || process.env.MEILISEARCH_URL || 'http://127.0.0.1:17700').replace(/\/$/, '');
    this.apiKey = options.apiKey ?? process.env.MEILI_MASTER_KEY ?? 'makani_local_dev_only';
    this.indexName = options.indexName || DEFAULT_PROPERTIES_INDEX;
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.forceUnavailable = false;
  }

  /**
   * @param {string} path
   * @param {{method?: string, body?: unknown, timeoutMs?: number}} [options]
   */
  async request(path, options = {}) {
    if (this.forceUnavailable) {
      throw new Error('Meilisearch simulated outage');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? this.timeoutMs);
    try {
      const response = await fetch(`${this.url}${path}`, {
        method: options.method || 'GET',
        headers: {
          ...(this.apiKey ? {Authorization: `Bearer ${this.apiKey}`} : {}),
          ...(options.body !== undefined ? {'Content-Type': 'application/json'} : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      if (!response.ok) {
        const error = new Error(data?.message || `Meilisearch HTTP ${response.status}`);
        /** @type {any} */ (error).status = response.status;
        /** @type {any} */ (error).code = data?.code;
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async health() {
    return this.request('/health');
  }

  /** @param {number} taskUid @param {number} [maxWaitMs] */
  async waitForTask(taskUid, maxWaitMs = 20000) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      const task = await this.request(`/tasks/${taskUid}`);
      if (task.status === 'succeeded') return task;
      if (task.status === 'failed' || task.status === 'canceled') {
        throw new Error(`Meilisearch task ${taskUid} ${task.status}: ${task.error?.message || 'unknown'}`);
      }
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error(`Meilisearch task ${taskUid} timed out`);
  }

  /** @param {string} [indexName] */
  async ensureIndex(indexName = this.indexName) {
    try {
      await this.request(`/indexes/${encodeURIComponent(indexName)}`, {timeoutMs: 10000});
    } catch (error) {
      if (/** @type {any} */ (error).status !== 404) throw error;
      const created = await this.request('/indexes', {
        method: 'POST',
        body: {uid: indexName, primaryKey: 'id'},
        timeoutMs: 10000,
      });
      await this.waitForTask(created.taskUid, 30000);
      await this.setSynonyms(GENERAL_SEARCH_SYNONYMS,indexName);
    }
    const {synonyms: unused,...settings}=PROPERTIES_INDEX_SETTINGS;
    void unused;
    const task = await this.request(`/indexes/${encodeURIComponent(indexName)}/settings`, {
      method: 'PATCH',
      body: settings,
      timeoutMs: 10000,
    });
    await this.waitForTask(task.taskUid, 30000);
  }

  /** @param {Record<string,string[]>} synonyms @param {string} [indexName] */
  async setSynonyms(synonyms,indexName=this.indexName) {
    const task=await this.request(`/indexes/${encodeURIComponent(indexName)}/settings/synonyms`,{method:'PUT',body:synonyms});
    await this.waitForTask(task.taskUid);
  }

  /** @param {string} [indexName] */
  async getSettings(indexName = this.indexName) {
    return this.request(`/indexes/${encodeURIComponent(indexName)}/settings`);
  }

  /** @param {Record<string, any>[]} docs @param {string} [indexName] */
  async addDocuments(docs, indexName = this.indexName) {
    if (!docs.length) return null;
    const task = await this.request(`/indexes/${encodeURIComponent(indexName)}/documents?primaryKey=id`, {
      method: 'POST',
      body: docs,
      timeoutMs: 15000,
    });
    return this.waitForTask(task.taskUid, 30000);
  }

  /** @param {string} id @param {string} [indexName] */
  async deleteDocument(id, indexName = this.indexName) {
    const task = await this.request(`/indexes/${encodeURIComponent(indexName)}/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return this.waitForTask(task.taskUid);
  }

  /** @param {string[]} ids @param {string} [indexName] */
  async deleteDocuments(ids, indexName = this.indexName) {
    if (!ids.length) return null;
    const task = await this.request(`/indexes/${encodeURIComponent(indexName)}/documents/delete-batch`, {
      method: 'POST',
      body: ids,
    });
    return this.waitForTask(task.taskUid);
  }

  /** @param {string} id @param {string} [indexName] */
  async getDocument(id, indexName = this.indexName) {
    try {
      return await this.request(`/indexes/${encodeURIComponent(indexName)}/documents/${encodeURIComponent(id)}`);
    } catch (error) {
      if (/** @type {any} */ (error).status === 404) return null;
      throw error;
    }
  }

  /**
   * Lists `(id, stateVersion)` pairs from Meilisearch for reconciliation.
   * @param {string} [indexName]
   */
  async isEmpty(indexName = this.indexName) {
    const page=await this.request(`/indexes/${encodeURIComponent(indexName)}/documents?fields=id&limit=1`);
    return page.results.length===0;
  }

  async listDocumentVersions(indexName = this.indexName) {
    /** @type {Map<string, number>} */
    const versions = new Map();
    let offset = 0;
    const limit = 1000;
    while (true) {
      const page = await this.request(
        `/indexes/${encodeURIComponent(indexName)}/documents?fields=id,stateVersion&limit=${limit}&offset=${offset}`,
      );
      const results = Array.isArray(page?.results) ? page.results : [];
      for (const row of results) {
        versions.set(String(row.id), Number(row.stateVersion ?? 0));
      }
      if (results.length < limit) break;
      offset += limit;
    }
    return versions;
  }

  /** @param {string} fromIndex @param {string} toIndex */
  async swapIndexes(fromIndex, toIndex) {
    const task = await this.request('/swap-indexes', {
      method: 'POST',
      body: [{indexes: [fromIndex, toIndex]}],
      timeoutMs: 10000,
    });
    return this.waitForTask(task.taskUid, 30000);
  }

  /** @param {string} indexName */
  async deleteIndex(indexName) {
    try {
      const task = await this.request(`/indexes/${encodeURIComponent(indexName)}`, {
        method: 'DELETE',
        timeoutMs: 10000,
      });
      return await this.waitForTask(task.taskUid, 30000);
    } catch (error) {
      if (/** @type {any} */ (error).status === 404) return null;
      throw error;
    }
  }

  /** @param {Record<string, any>} payload @param {string} [indexName] */
  async search(payload, indexName = this.indexName) {
    return this.request(`/indexes/${encodeURIComponent(indexName)}/search`, {
      method: 'POST',
      body: payload,
    });
  }
}
