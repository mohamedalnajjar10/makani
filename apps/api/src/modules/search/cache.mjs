import {createHash} from 'node:crypto';
import Redis from 'ioredis';
import {resolveValkeyUrl} from '../../config.mjs';

/**
 * Valkey L2 cache with in-process Singleflight coalescing and ±10% TTL jitter
 * (Master Plan Section 20.1).
 */
export class SearchCache {
  /** @param {{url?: string, keyPrefix?: string}} [options] */
  constructor(options = {}) {
    this.keyPrefix = options.keyPrefix || 'makani:search';
    this.versionKey = `${this.keyPrefix}:version`;
    /** @type {Map<string, Promise<unknown>>} */
    this.inflight = new Map();
    this.localVersion = '1';
    this.redis = new Redis(resolveValkeyUrl(options.url), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1000,
      enableOfflineQueue: false,
    });
    this.redis.on('error', () => {
      // Cache is derived and optional; never crash on Valkey transient error.
    });
  }

  async ensureConnected() {
    if (String(this.redis.status) === 'ready') return true;
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      return String(this.redis.status) === 'ready';
    } catch {
      return false;
    }
  }

  async getNamespaceVersion() {
    if (!(await this.ensureConnected())) return this.localVersion;
    try {
      const version = await this.redis.get(this.versionKey);
      if (version) {
        this.localVersion = version;
        return version;
      }
      await this.redis.set(this.versionKey, this.localVersion, 'NX');
      return this.localVersion;
    } catch {
      return this.localVersion;
    }
  }

  /**
   * Bumps cache namespace version synchronously on withdrawal, suspension, or reindex.
   */
  async invalidateAll() {
    this.localVersion = String(Number(this.localVersion) + 1);
    if (!(await this.ensureConnected())) return;
    try {
      const next = await this.redis.incr(this.versionKey);
      this.localVersion = String(next);
    } catch {
      // Fallback to local version bump.
    }
  }

  /**
   * @param {string} scope
   * @param {unknown} keyPayload
   */
  hashKey(scope, keyPayload) {
    const digest = createHash('sha256')
      .update(JSON.stringify(keyPayload))
      .digest('hex')
      .slice(0, 24);
    return `${scope}:${digest}`;
  }

  /**
   * @template T
   * @param {string} scope
   * @param {unknown} keyPayload
   * @param {number} baseTtlSeconds
   * @param {() => Promise<T>} loader
   * @returns {Promise<{value: T, cached: boolean}>}
   */
  async getOrCompute(scope, keyPayload, baseTtlSeconds, loader) {
    const version = await this.getNamespaceVersion();
    const fullKey = `${this.keyPrefix}:v${version}:${this.hashKey(scope, keyPayload)}`;

    if (await this.ensureConnected()) {
      try {
        const hit = await this.redis.get(fullKey);
        if (hit !== null) {
          return {value: JSON.parse(hit), cached: true};
        }
      } catch {
        // Proceed to loader.
      }
    }

    const existing = this.inflight.get(fullKey);
    if (existing) {
      const value = /** @type {T} */ (await existing);
      return {value, cached: true};
    }

    const promise = (async () => {
      const computed = await loader();
      if (await this.ensureConnected()) {
        try {
          const jitterFactor = 0.9 + Math.random() * 0.2;
          const ttlSeconds = Math.max(5, Math.round(baseTtlSeconds * jitterFactor));
          await this.redis.set(fullKey, JSON.stringify(computed), 'EX', ttlSeconds);
        } catch {
          // Ignore cache write errors.
        }
      }
      return computed;
    })();

    this.inflight.set(fullKey, promise);
    try {
      const value = await promise;
      return {value, cached: false};
    } finally {
      this.inflight.delete(fullKey);
    }
  }

  async close() {
    this.inflight.clear();
    try {
      this.redis.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
  }
}
