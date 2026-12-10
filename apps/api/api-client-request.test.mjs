import assert from 'node:assert/strict';
import {test} from 'node:test';
const {request} = /** @type {typeof import('../../packages/api-client/src/request.js')} */ (
  await import(new URL('../../packages/api-client/src/request.ts', import.meta.url).href)
);

test('API requests keep the configured origin and generated path, query and headers', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({status:'ok'}));
  await request('/v1/locations/autocomplete?q=Cairo%20West', {
    baseUrl:'https://api.example.test', headers:{'accept-language':'ar'},
  });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(String(url), 'https://api.example.test/v1/locations/autocomplete?q=Cairo%20West');
  assert.equal(new Headers(options?.headers).get('accept-language'), 'ar');
  assert.equal(options?.redirect, 'error');
  await request('/health');
  assert.equal(fetch.mock.calls[1].arguments[0], '/health');
  await assert.rejects(request('https://api.example.test/health'), TypeError);
  assert.equal(fetch.mock.calls.length, 2);
});
