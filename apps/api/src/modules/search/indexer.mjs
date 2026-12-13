import {randomUUID} from 'node:crypto';
import {buildMeilisearchDocument} from './meilisearch.mjs';

/**
 * Search Indexer & Reconciler (Master Plan Section 12.4 & 12.7).
 *
 * Out-of-order protection:
 *  - NEVER trusts event payloads to index data.
 *  - Loads authoritative live state (`status`, `liveRevisionId`, `stateVersion`) from PropertySearchSource.
 *  - If live status !== 'PUBLISHED', deletes from Meilisearch even if an old `property.published` event arrives.
 *  - Checks existing Meilisearch document `stateVersion` so stale updates never overwrite newer state.
 */
export class SearchIndexer {
  /**
   * @param {import('./meilisearch.mjs').MeilisearchClient} meili
   * @param {import('./source.mjs').PropertySearchSource} source
   * @param {import('./cache.mjs').SearchCache} cache
   */
  constructor(meili, source, cache) {
    this.meili = meili;
    this.source = source;
    this.cache = cache;
    this.paused = false;
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  /**
   * Syncs a single property by reading live truth from PropertySearchSource.
   * @param {string} propertyId
   * @param {number} [incomingEventVersion]
   */
  async syncPropertyFromTruth(propertyId, incomingEventVersion) {
    return this.source.writeIndex(() => this.#sync(propertyId, incomingEventVersion));
  }

  /** @param {string} propertyId @param {number} [incomingEventVersion] */
  async #sync(propertyId, incomingEventVersion) {
    const live = await this.source.getLivePropertyState(propertyId);
    if (!live || live.status !== 'PUBLISHED') {
      await this.meili.deleteDocument(propertyId);
      await this.cache.invalidateAll();
      await this.triggerWebRevalidate(live?.refCode);
      return {action: 'deleted', propertyId};
    }

    const existing = await this.meili.getDocument(propertyId);
    const existingVersion = existing ? Number(existing.stateVersion ?? 0) : -1;
    if (existingVersion > Number(live.stateVersion)) {
      return {action: 'skipped_stale_live', propertyId};
    }
    if (typeof incomingEventVersion === 'number' && existingVersion >= Number(live.stateVersion) && incomingEventVersion < existingVersion) {
      return {action: 'skipped_stale_event', propertyId};
    }

    const doc = buildMeilisearchDocument(live);
    await this.meili.addDocuments([doc]);
    await this.cache.invalidateAll();
    await this.triggerWebRevalidate(live.refCode);
    return {action: 'indexed', propertyId, stateVersion: live.stateVersion};
  }

  /**
   * Drains a batch of unprocessed outbox events (HIGH priority first).
   * @param {number} [limit]
   */
  async drainOutboxBatch(limit = 100) {
    if (this.paused) return {processed: 0, paused: true};
    const processed = await this.source.processOutboxEvents(limit, async event => {
      const versioned=['property.published','property.updated','property.hidden'].includes(event.eventType);
      await this.#sync(String(event.propertyId), versioned ? Number(event.stateVersion ?? 0) : undefined);
    });
    return {processed, paused: false};
  }

  /**
   * Nightly Reconciliation Job (Master Plan Section 12.4):
   * Compares (id, stateVersion) between live PUBLISHED rows and Meilisearch,
   * deleting orphans and upserting missing/outdated documents.
   */
  async reconcileIndex() {
    return this.source.writeIndex(() => this.#reconcileIndex());
  }

  async #reconcileIndex() {
    await this.meili.ensureIndex();
    const published = await this.source.listPublishedForIndexing();
    const indexedVersions = await this.meili.listDocumentVersions();

    /** @type {Map<string, Record<string, any>>} */
    const publishedById = new Map();
    for (const row of published) publishedById.set(String(row.id), row);

    /** @type {string[]} */
    const orphanIds = [];
    for (const id of indexedVersions.keys()) {
      if (!publishedById.has(id)) orphanIds.push(id);
    }

    /** @type {Record<string, any>[]} */
    const toUpsert = [];
    for (const [id, row] of publishedById.entries()) {
      const currentVersion = indexedVersions.get(id);
      if (currentVersion === undefined || currentVersion !== Number(row.stateVersion)) {
        toUpsert.push(buildMeilisearchDocument(row));
      }
    }

    if (orphanIds.length > 0) await this.meili.deleteDocuments(orphanIds);
    if (toUpsert.length > 0) await this.meili.addDocuments(toUpsert);
    if (orphanIds.length > 0 || toUpsert.length > 0) {
      await this.cache.invalidateAll();
    }
    return {
      deletedOrphans: orphanIds.length,
      upserted: toUpsert.length,
      totalPublished: published.length,
    };
  }

  /**
   * Zero-downtime full index rebuild (Master Plan Section 12.4 & rebuild-search-index skill):
   * Indexes into a staging index `properties_v_<ts>`, verifies counts, swaps atomically,
   * then removes the old staging index.
   */
  async rebuildIndex() {
    return this.source.writeIndex(() => this.#rebuildIndex());
  }

  async #rebuildIndex() {
    const started = performance.now();
    await this.meili.ensureIndex(this.meili.indexName);
    const stagingIndex = `${this.meili.indexName}_v_${Date.now()}_${randomUUID().slice(0, 8)}`;
    await this.meili.ensureIndex(stagingIndex);
    const current=await this.meili.getSettings();
    if(current?.synonyms) await this.meili.setSynonyms(current.synonyms,stagingIndex);

    const published = await this.source.listPublishedForIndexing();
    const docs = published.map(record => buildMeilisearchDocument(record));

    const batchSize = 500;
    for (let i = 0; i < docs.length; i += batchSize) {
      await this.meili.addDocuments(docs.slice(i, i + batchSize), stagingIndex);
    }

    const stagedVersions = await this.meili.listDocumentVersions(stagingIndex);
    if (stagedVersions.size !== docs.length || docs.some(doc => stagedVersions.get(doc.id) !== doc.stateVersion)) {
      await this.meili.deleteIndex(stagingIndex);
      throw new Error(`Rebuild verification failed: expected ${docs.length}, got ${stagedVersions.size}`);
    }

    await this.meili.swapIndexes(this.meili.indexName, stagingIndex);
    await this.meili.deleteIndex(stagingIndex);
    await this.cache.invalidateAll();

    return {
      status: /** @type {const} */ ('reindexed'),
      indexName: this.meili.indexName,
      indexedCount: docs.length,
      durationMs: Math.max(0, Math.round((performance.now() - started) * 100) / 100),
    };
  }

  /**
   * Optional on-demand ISR revalidation webhook to Next.js when configured.
   * @param {string | undefined} refCode
   */
  async triggerWebRevalidate(refCode,attempt=0) {
    const revalidateUrl = process.env.WEB_REVALIDATE_URL;
    const secret = process.env.WEB_REVALIDATE_SECRET;
    if (!revalidateUrl || !secret || !refCode) return;
    try {
      const response=await fetch(revalidateUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'x-revalidate-secret': secret},
        body: JSON.stringify({tags: [`property:${refCode}`, 'listings:public']}),
        signal: AbortSignal.timeout(1500),
      });
      if(!response.ok) throw new Error('ISR unavailable');
    } catch {
      process.stderr.write('search.revalidation.failed\n');
      if(attempt<3) setTimeout(()=>void this.triggerWebRevalidate(refCode,attempt+1),1000*2**attempt).unref();

    }
  }
}
