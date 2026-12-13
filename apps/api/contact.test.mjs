import assert from 'node:assert/strict';
import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

test('Contact reveal is private, replay-safe and limited under concurrent Cairo-day requests', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const app = await createApp();
  let actor = null, owner = null, property = null;
  try {
    await app.init();
    const server = app.getHttpAdapter().getInstance();
    const email = randomUUID() + '@example.test';
    const password = randomBytes(24).toString('base64url');
    const ip = 'fd04::' + randomBytes(2).toString('hex');
    const registered = await server.inject({method: 'POST', url: '/v1/auth/register', remoteAddress: ip,
      headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Synthetic seeker'}});
    assert.equal(registered.statusCode, 201);
    actor = registered.json().id;
    const login = await server.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: ip, payload: {email,password}});
    assert.equal(login.statusCode, 200);
    const authorization = 'Bearer ' + login.json().accessToken;
    const phone = '+2015' + String(randomInt(100000000)).padStart(8, '0');
    owner = (await propertyPool.query(`
      INSERT INTO users (email,full_name,phone_e164,phone_verified_at,role)
      VALUES ($1,'Synthetic advertiser',$2,now(),'LISTER') RETURNING id
    `, [randomUUID() + '@example.test', phone])).rows[0].id;
    property = (await propertyPool.query(`
      INSERT INTO properties (owner_id,category_id,purpose) VALUES ($1,1,'SALE') RETURNING id,ref
    `, [owner])).rows[0];
    const {rows: [revision]} = await propertyPool.query(`
      INSERT INTO property_revisions (property_id,state,content,public_location,price_egp)
      VALUES ($1,'APPROVED',$2,$3,1000000) RETURNING id
    `, [property.id, {title:'Synthetic listing', description:'Synthetic contact test', rentPeriod:null},
      {precision:'AREA_ONLY', areaIds:[1,17], point:null}]);
    const url = '/v1/properties/' + property.id + '/contact-reveal';
    const key = randomUUID();
    const kind = /** @type {const} */ ('POST');
    const request = (/** @type {string} */ idempotencyKey, channel = 'PHONE') => server.inject({
      method: kind, url, payload: {channel}, headers: {authorization, 'idempotency-key': idempotencyKey}, remoteAddress: ip,
    });
    assert.equal((await server.inject({method: kind,url,payload:{channel:'PHONE'}})).statusCode,401);
    assert.equal((await request(key)).statusCode,404);
    await propertyPool.query(`
      UPDATE properties SET status='PUBLISHED',live_revision_id=$2,expires_at=now()+interval '1 hour' WHERE id=$1
    `, [property.id, revision.id]);
    const listing = await server.inject({method:'GET',url:'/v1/public/properties/' + property.ref});
    assert.equal(listing.statusCode,200);
    assert(!listing.payload.includes(phone));
    // Promise order does not determine which requests acquire the quota lock first.
    const duplicates = await Promise.all([request(key), request(key)]);
    for (const result of duplicates) {
      assert.equal(result.statusCode,200);
      assert.equal(result.headers['cache-control'],'private, no-store');
      assert.equal(result.json().phone,phone);
    }
    const results = await Promise.all(Array.from({length:30}, () => request(randomUUID())));
    assert.equal(results.filter(result => result.statusCode === 200).length,4);
    assert.equal(results.filter(result => result.statusCode === 429).length,26);
    assert.equal((await request(key)).statusCode,200);
    assert.equal((await request(key,'WHATSAPP')).statusCode,409);
    const audit = await propertyPool.query('SELECT ip_hash,channel FROM contact_reveals WHERE viewer_id=$1', [actor]);
    assert.equal(audit.rowCount,5);
    for (const row of audit.rows) {
      assert.match(row.ip_hash,/^[a-f0-9]{64}$/);
      assert.equal(row.channel,'PHONE');
    }
    const outbox = await propertyPool.query("SELECT payload FROM outbox_events WHERE aggregate_id=$1 AND event='contact.revealed'", [property.id]);
    assert.equal(outbox.rowCount,5);
    assert(!JSON.stringify(outbox.rows).includes(phone));
    await propertyPool.query("UPDATE contact_reveals SET created_at=now()-interval '30 hours' WHERE viewer_id=$1", [actor]);
    await propertyPool.query(`
      INSERT INTO contact_reveals (property_id,viewer_id,ip_hash,key_hash,channel,created_at)
      SELECT $1,$2,$3,replace(uuidv7()::text,'-','') || repeat('0',32),'PHONE',
        date_trunc('day',now(),'Africa/Cairo') FROM generate_series(1,30)
    `, [property.id,actor,audit.rows[0].ip_hash]);
    assert.equal((await request(randomUUID())).statusCode,429);
    await propertyPool.query("UPDATE contact_reveals SET created_at=now()-interval '30 hours' WHERE viewer_id=$1", [actor]);
    assert.equal((await request(randomUUID(),'WHATSAPP')).statusCode,200);
    await propertyPool.query("UPDATE properties SET expires_at=now() WHERE id=$1", [property.id]);
    assert.equal((await request(key)).statusCode,404);
    assert.equal((await server.inject({method:'DELETE',url:'/v1/me',headers:{authorization}})).statusCode,204);
    const {rows:[retained]} = await propertyPool.query(`
      SELECT count(*)::int AS total, count(viewer_id)::int AS identified,
             count(ip_hash)::int AS ip_hashes, count(key_hash)::int AS key_hashes
      FROM contact_reveals WHERE property_id=$1
    `, [property.id]);
    assert.deepEqual(retained, {total:36, identified:0, ip_hashes:0, key_hashes:0});
  } finally {
    if (property) {
      await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id=$1',[property.id]);
      await propertyPool.query("UPDATE properties SET status='ARCHIVED',live_revision_id=NULL WHERE id=$1",[property.id]);
      await propertyPool.query('DELETE FROM property_revisions WHERE property_id=$1',[property.id]);
      await propertyPool.query('DELETE FROM properties WHERE id=$1',[property.id]);
    }
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[actor,owner].filter(Boolean)]);
    await app.close();
  }
});
