import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

test('Favorites are private, idempotent under concurrency, and omit unavailable listings', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const app = await createApp();
  const users = /** @type {string[]} */ ([]);
  const propertyIds = /** @type {string[]} */ ([]);
  try {
    await app.init();
    const server = app.getHttpAdapter().getInstance();
    const remoteAddress = () => `fd04::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    async function register() {
      const email = `${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      const registration = await server.inject({method: 'POST', url: '/v1/auth/register', remoteAddress: remoteAddress(),
        headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Synthetic collector'}});
      assert.equal(registration.statusCode, 201);
      const {id} = registration.json();
      users.push(id);
      const login = await server.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: remoteAddress(), payload: {email, password}});
      assert.equal(login.statusCode, 200);
      return {id, authorization: `Bearer ${login.json().accessToken}`};
    }
    const owner = await register();
    const other = await register();
    for (let sequence = 0; sequence < 21; sequence++) {
      const {rows: [draft]} = await propertyPool.query(`
        INSERT INTO properties (owner_id, category_id, purpose) VALUES ($1, 1, 'SALE') RETURNING id
      `, [other.id]);
      propertyIds.push(draft.id);
      const {rows: [revision]} = await propertyPool.query(`
        INSERT INTO property_revisions (property_id, state, content)
        VALUES ($1, 'APPROVED', '{"title":"Synthetic favorite"}') RETURNING id
      `, [draft.id]);
      await propertyPool.query(`
        UPDATE properties SET status='PUBLISHED', live_revision_id=$2, expires_at=now() + interval '1 hour' WHERE id=$1
      `, [draft.id, revision.id]);
    }
    const base = '/v1/me/favorites';
    const favorite = `${base}/${propertyIds[0]}`;
    for (const [method, url] of /** @type {const} */ ([['GET', base], ['GET', favorite], ['PUT', favorite], ['DELETE', favorite]])) {
      assert.equal((await server.inject({method, url})).statusCode, 401);
    }
    const save = (/** @type {string} */ id) => server.inject({
      method: 'PUT', url: `${base}/${id}`, headers: {authorization: owner.authorization},
    });
    const writes = await Promise.all([save(propertyIds[0]), save(propertyIds[0]), ...propertyIds.slice(1).map(save)]);
    assert(writes.every(response => response.statusCode === 200 && response.json().saved === true));
    const asOwner = {authorization: owner.authorization};
    const asOther = {authorization: other.authorization};
    const first = await server.inject({method: 'GET', url: base, headers: asOwner});
    assert.equal(first.headers['cache-control'], 'private, no-store');
    assert.equal(first.json().items.length, 20);
    const second = await server.inject({method: 'GET', url: `${base}?cursor=${first.json().next}`, headers: asOwner});
    assert.equal(second.json().items.length, 1);
    assert.equal(second.json().next, null);
    assert.equal(new Set([...first.json().items, ...second.json().items].map(item => item.propertyId)).size, 21);
    assert.deepEqual((await server.inject({method: 'GET', url: base, headers: asOther})).json(), {items: [], next: null});
    assert.deepEqual((await server.inject({method: 'DELETE', url: favorite, headers: asOther})).json(), {saved: false});
    assert.deepEqual((await server.inject({method: 'GET', url: favorite, headers: asOwner})).json(), {saved: true});
    await propertyPool.query("UPDATE properties SET expires_at=now() WHERE id=$1", [propertyIds[0]]);
    assert.equal((await save(propertyIds[0])).statusCode, 404);
    assert.deepEqual((await server.inject({method: 'GET', url: favorite, headers: asOwner})).json(), {saved: false});
    for (let replay = 0; replay < 2; replay++) {
      assert.deepEqual((await server.inject({method: 'DELETE', url: favorite, headers: asOwner})).json(), {saved: false});
    }
  } finally {
    await propertyPool.query('UPDATE properties SET status = $2, live_revision_id = NULL WHERE id = ANY($1::uuid[])', [propertyIds, 'ARCHIVED']);
    await propertyPool.query('DELETE FROM property_revisions WHERE property_id = ANY($1::uuid[])', [propertyIds]);
    await propertyPool.query('DELETE FROM properties WHERE id = ANY($1::uuid[])', [propertyIds]);
    await propertyPool.query('DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[])', [users]);
    await propertyPool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
    await app.close();
  }
});
