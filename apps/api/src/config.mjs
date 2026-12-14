const HEX_64 = /^[a-fA-F0-9]{64}$/;

export const isProduction = () => process.env.NODE_ENV === 'production';

/** @param {string | undefined} value */
function isValidHttpUrl(value) {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** @param {string} [override] */
export function resolveDatabaseUrl(override) {
  const url = override || process.env.DATABASE_URL;
  if (url) return url;
  if (isProduction()) {
    throw new Error('Missing required DATABASE_URL in production');
  }
  return 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev';
}

/** @param {string} [override] */
export function resolveValkeyUrl(override) {
  const url = override || process.env.VALKEY_URL;
  if (url) return url;
  if (isProduction()) {
    throw new Error('Missing required VALKEY_URL in production');
  }
  return 'redis://127.0.0.1:16379';
}

/** @param {string} [override] */
export function resolveMeilisearchUrl(override) {
  const url = override || process.env.MEILISEARCH_URL;
  if (url) return url.replace(/\/$/, '');
  if (isProduction()) {
    throw new Error('Missing required MEILISEARCH_URL in production');
  }
  return 'http://127.0.0.1:17700';
}

/** @param {string} [override] */
export function resolveMeilisearchKey(override) {
  if (override !== undefined) return override;
  if (process.env.MEILI_MASTER_KEY !== undefined && process.env.MEILI_MASTER_KEY !== '') {
    return process.env.MEILI_MASTER_KEY;
  }
  if (isProduction()) {
    throw new Error('Missing required MEILI_MASTER_KEY in production');
  }
  return 'makani_local_dev_only';
}

/**
 * Validates critical runtime configuration on boot in production so misconfigured
 * deployments fail fast instead of silently falling back to dev defaults or returning 503 lazily.
 */
export function assertProductionConfig() {
  if (!isProduction()) return;
  /** @type {string[]} */
  const errors = [];

  if (!process.env.DATABASE_URL) errors.push('DATABASE_URL is required');
  if (!process.env.VALKEY_URL) errors.push('VALKEY_URL is required');
  if (!isValidHttpUrl(process.env.MEILISEARCH_URL)) errors.push('MEILISEARCH_URL must be a valid http(s) URL');
  if (!process.env.MEILI_MASTER_KEY) errors.push('MEILI_MASTER_KEY is required');
  if (!HEX_64.test(process.env.AUTH_SIGNING_KEY ?? '')) errors.push('AUTH_SIGNING_KEY must be a 64-character hex string');
  if (!HEX_64.test(process.env.ADMIN_TOTP_KEY ?? '')) errors.push('ADMIN_TOTP_KEY must be a 64-character hex string');
  if (!HEX_64.test(process.env.CONTACT_AUDIT_KEY ?? '')) errors.push('CONTACT_AUDIT_KEY must be a 64-character hex string');
  if (!isValidHttpUrl(process.env.MAKANI_WEB_ORIGIN)) errors.push('MAKANI_WEB_ORIGIN must be a valid http(s) origin');
  if (!isValidHttpUrl(process.env.MAKANI_ADMIN_ORIGIN)) errors.push('MAKANI_ADMIN_ORIGIN must be a valid http(s) origin');
  if (!isValidHttpUrl(process.env.PROPERTY_S3_ENDPOINT)) errors.push('PROPERTY_S3_ENDPOINT must be a valid http(s) URL');
  if (!process.env.PROPERTY_S3_ACCESS_KEY || !process.env.PROPERTY_S3_SECRET_KEY) {
    errors.push('PROPERTY_S3_ACCESS_KEY and PROPERTY_S3_SECRET_KEY are required');
  }
  if (process.env.OTP_LOCAL_ENABLED === '1') {
    errors.push('OTP_LOCAL_ENABLED must not be enabled in production');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration:\n- ${errors.join('\n- ')}`);
  }
}
