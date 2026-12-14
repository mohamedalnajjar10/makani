import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {HttpException, ServiceUnavailableException} from '@nestjs/common';
import Redis from 'ioredis';
import {isProduction, resolveValkeyUrl} from '../../config.mjs';

const increment = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

/** @param {string | undefined} raw */
function normalizeIp(raw) {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/^::ffff:/i, '');
  return isIP(trimmed) ? trimmed : '';
}

/**
 * Resolves the effective client IP for rate limiting.
 * Forwarded headers are honored ONLY when the immediate peer IP is listed in TRUSTED_PROXY_IPS.
 * In production, CF-Connecting-IP is only trusted when TRUST_CLOUDFLARE_HEADER=1 is explicitly set
 * (preventing header spoofing behind non-Cloudflare proxies such as Nginx/ALB/Envoy).
 * @param {{ip: string, headers: Record<string, string | string[] | undefined>}} request
 * @param {string} [trustedConfig]
 * @param {boolean} [trustCloudflare]
 */
export function resolveClientIp(
  request,
  trustedConfig = process.env.TRUSTED_PROXY_IPS ?? '',
  trustCloudflare = isProduction()
    ? process.env.TRUST_CLOUDFLARE_HEADER === '1'
    : process.env.TRUST_CLOUDFLARE_HEADER !== '0',
) {
  const peer = normalizeIp(request.ip) || request.ip;
  const trusted = new Set(trustedConfig.split(',').map(normalizeIp).filter(Boolean));
  if (!trusted.size || !trusted.has(peer)) return peer;

  if (trustCloudflare) {
    const cf = request.headers['cf-connecting-ip'];
    const cfIp = normalizeIp(Array.isArray(cf) ? cf[0] : cf);
    if (cfIp) return cfIp;
  }

  const xff = request.headers['x-forwarded-for'];
  const list = (Array.isArray(xff) ? xff.join(',') : (xff ?? ''))
    .split(',').map(normalizeIp).filter(Boolean);
  for (let i = list.length - 1; i >= 0; i--) {
    if (!trusted.has(list[i])) return list[i];
  }
  return list[0] || peer;
}

export class IdentityThrottle {
  redis = new Redis(resolveValkeyUrl(), {
    lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: true, connectTimeout: 2000, commandTimeout: 2000,
  });

  constructor() {
    // Commands already translate connection failures to a 503 without exposing connection details.
    this.redis.on('error', () => {});
  }

  /** @param {string} scope @param {string} subject @param {number} limit @param {number} [windowSeconds] */
  async check(scope, subject, limit, windowSeconds = 60) {
    const key = createHash('sha256').update(subject).digest('hex');
    const count = await this.redis.eval(increment, 1, `makani:auth:${scope}:${key}`, windowSeconds)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (Number(count) > limit) throw new HttpException('', 429);
  }

  onModuleDestroy() { this.redis.disconnect(); }
}
