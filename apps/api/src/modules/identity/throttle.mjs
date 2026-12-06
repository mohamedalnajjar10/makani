import {createHash} from 'node:crypto';
import {HttpException, ServiceUnavailableException} from '@nestjs/common';
import Redis from 'ioredis';

const increment = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

export class IdentityThrottle {
  redis = new Redis(process.env.VALKEY_URL || 'redis://127.0.0.1:16379', {
    lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: true, connectTimeout: 2000, commandTimeout: 2000,
  });

  /** @param {string} scope @param {string} ip @param {number} limit @param {number} [windowSeconds] */
  async check(scope, ip, limit, windowSeconds = 60) {
    const key = createHash('sha256').update(ip).digest('hex');
    const count = await this.redis.eval(increment, 1, `makani:auth:${scope}:${key}`, windowSeconds)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (Number(count) > limit) throw new HttpException('', 429);
  }

  onModuleDestroy() { this.redis.disconnect(); }
}
