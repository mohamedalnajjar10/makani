import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';

test('anonymous clients can read the phase-one location and category contracts', async () => {
  const app = await createApp();
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    /** @param {string} path @param {number} [status] */
    async function request(path, status = 200) {
      const response = await api.inject({method: 'GET', url: '/v1' + path});
      assert.equal(response.statusCode, status, response.body);
      return response.json();
    }

    assert.equal((await request('/categories')).length, 11);
    assert.equal((await request('/amenities')).length, 9);
    const attributes = await request('/categories/lands/attributes-schema');
    assert(attributes.sale.properties.attributes.required.includes('land_use'));
    assert(attributes.rent.required.includes('rentPeriod'));
    await request('/categories/unknown/attributes-schema', 404);
    assert.equal((await request('/locations/governorates')).length, 27);
    const cities = await request('/locations/governorates/cairo/cities');
    assert(cities.some((/** @type {{slug:string}} */ city) => city.slug === 'new-cairo'));
    await request('/locations/governorates/unknown/cities', 404);
    assert(Array.isArray(await request('/locations/cities/17/districts')));
    assert(Array.isArray(await request('/locations/cities/17/compounds')));
    await request('/locations/cities/2147483647/districts', 404);
    await request('/locations/cities/invalid/compounds', 400);
    assert.equal((await request('/locations/resolve?path=cairo/new-cairo'))[1].type, 'CITY');
    const district = await request('/locations/resolve?path=cairo/new-cairo/fifth-settlement');
    assert.equal(district[2].type, 'DISTRICT');
    assert.deepEqual((await request('/locations/autocomplete?q=5th%20Settlement')).map(
      (/** @type {{type:string, slug:string}} */ item) => [item.type, item.slug]), [['DISTRICT', 'fifth-settlement']]);
    await request('/locations/resolve?path=cairo/unknown', 404);
    const matches = await request('/locations/autocomplete?q=' + encodeURIComponent('القاهره الجديده'));
    assert(matches.some((/** @type {{slug:string}} */ item) => item.slug === 'new-cairo'));
    await request('/locations/autocomplete?q=q', 400);
  } finally {
    await app.close();
  }
});
