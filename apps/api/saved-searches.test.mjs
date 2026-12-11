import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

test('Saved search filters, idempotency keys and row ownership', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const app = await createApp();
  const users = /** @type {string[]} */ ([]);
  try {
    await app.init();
    const server = app.getHttpAdapter().getInstance();
    const remoteAddress = () => `fd04::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    async function createAccount() {
      const email = `${randomUUID()}@example.test`;
      const password = randomBytes(24).toString('base64url');
      const register = await server.inject({method: 'POST', url: '/v1/auth/register', remoteAddress: remoteAddress(),
        headers: {'idempotency-key': randomUUID()}, payload: {email, password, fullName: 'Synthetic search'}});
      assert.equal(register.statusCode, 201);
      users.push(register.json().id);
      const login = await server.inject({method: 'POST', url: '/v1/auth/login', remoteAddress: remoteAddress(), payload: {email, password}});
      assert.equal(login.statusCode, 200);
      return {authorization: `Bearer ${login.json().accessToken}`};
    }
    const owner = await createAccount();
    const other = await createAccount();
    const base = '/v1/me/saved-searches';
    const payload = {name: 'Cairo apartments', filters: {gov: 'cairo', priceMax: 5000000, purpose: 'SALE'},
      locale: 'ar', frequency: 'INSTANT', active: true, notifyPriceDrops: true};
    const headers = {...owner, 'idempotency-key': randomUUID()};
    const create = {method: /** @type {const} */ ('POST'), url: base, headers, payload};
    assert.equal((await server.inject({method: 'GET', url: base})).statusCode, 401);
    assert.equal((await server.inject({...create, headers: owner})).statusCode, 400);
    assert.equal((await server.inject({...create, payload: {...payload, filters: {bbox: 'invalid'}}})).statusCode, 400);
    const [first, second] = await Promise.all([server.inject(create), server.inject(create)]);
    assert.equal(first.statusCode, 201);
    assert.equal(second.statusCode, 201);
    const saved = first.json();
    assert.equal(saved.id, second.json().id);
    assert.deepEqual(saved.filters, payload.filters);
    assert.equal((await server.inject({...create, payload: {...payload, frequency: 'DAILY'}})).statusCode, 409);
    assert.deepEqual((await server.inject({method: 'GET', url: base, headers: other})).json(), {items: [], next: null});
    const url = `${base}/${saved.id}`;
    assert.equal((await server.inject({method: 'GET', url, headers: other})).statusCode, 404);
    assert.equal((await server.inject({method: 'PATCH', url, headers: other, payload: {active: false}})).statusCode, 404);
    assert.equal((await server.inject({method: 'DELETE', url, headers: other})).statusCode, 404);
    const paused = await server.inject({method: 'PATCH', url, headers: owner, payload: {active: false, frequency: 'DAILY'}});
    assert.equal(paused.statusCode, 200);
    assert.equal(paused.json().active, false);
    assert.equal(paused.json().frequency, 'DAILY');
    assert.equal((await server.inject({method: 'DELETE', url, headers: owner})).statusCode, 200);
    assert.equal((await server.inject({method: 'GET', url, headers: owner})).statusCode, 404);
    assert.equal((await server.inject(create)).statusCode, 404);
  } finally {
    await propertyPool.query('DELETE FROM idempotency_records WHERE scope = ANY($1::text[])', [users.map(id => 'saved-searches.create:' + id)]);
    await propertyPool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
    await app.close();
  }
});
