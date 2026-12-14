import {randomUUID} from 'node:crypto';
import {ServiceUnavailableException} from '@nestjs/common';
import Redis from 'ioredis';
import {resolveValkeyUrl} from '../../config.mjs';
import {transaction} from '../../database.mjs';

const pending='makani:sponsors:pending';
const active='makani:sponsors:collect';
const prefix='makani:sponsors:';
const cairo=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo',dateStyle:'short'});
const add=`
  if not redis.call('SET',KEYS[1],'1','NX','EX',172800) then return 0 end
  redis.call('HINCRBY',KEYS[2],ARGV[1],1)
  redis.call('SADD',KEYS[3],KEYS[2])
  return 1
`;
const rotate=`
  if redis.call('EXISTS',KEYS[1]) == 0 then return 0 end
  redis.call('RENAME',KEYS[1],KEYS[2])
  redis.call('SREM',KEYS[3],KEYS[1])
  redis.call('SADD',KEYS[4],KEYS[2])
  return 1
`;

export class SponsorMetrics {
  redis=new Redis(resolveValkeyUrl(),{
    lazyConnect:true,maxRetriesPerRequest:0,connectTimeout:2000,commandTimeout:5000,
  });

  constructor() {
    // Let callers handle command failures without logging connection details.
    this.redis.on('error', () => {});
  }

  /** @param {string} slotId @param {string} actionId @param {'impressions'|'clicks'} kind */
  async record(slotId,actionId,kind) {
    await this.redis.eval(add,3,`${prefix}seen:${slotId}:${kind}:${actionId}`,`${prefix}live:${slotId}:${cairo.format(new Date())}`,active,kind)
      .catch(() => { throw new ServiceUnavailableException(); });
  }

  /** @param {string} key */
  async persist(key) {
    const [,batch,slot,day]=key.slice(prefix.length).split(':');
    if(!batch||!slot||!day) throw new Error('Invalid sponsorship batch key');
    const row=await this.redis.hgetall(key);
    if(Object.keys(row).length) await transaction(async db=>{
      const claim=await db.query('INSERT INTO sponsored_batches(id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id',[batch]);
      if(!claim.rowCount) return;
      await db.query(`INSERT INTO sponsored_daily(slot_id,day,impressions,clicks) VALUES ($1,$2,$3,$4)
        ON CONFLICT(slot_id,day) DO UPDATE SET impressions=sponsored_daily.impressions+EXCLUDED.impressions,
        clicks=sponsored_daily.clicks+EXCLUDED.clicks`,[slot,day,Number(row.impressions||0),Number(row.clicks||0)]);
    });
    await this.redis.multi().del(key).srem(pending,key).exec();
  }

  async flush() {
    for (const key of await this.redis.smembers(pending)) await this.persist(key);
    for (const key of await this.redis.smembers(active)) {
      const batch=prefix+'batch:'+randomUUID()+':'+key.slice((prefix+'live:').length);
      if(Number(await this.redis.eval(rotate,4,key,batch,active,pending))) await this.persist(batch);
    }
  }

  onModuleDestroy(){this.redis.disconnect();}
}
