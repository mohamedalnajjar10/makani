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
  await request('/health', {baseUrl:'https://api.example.test'});
  assert.equal(String(fetch.mock.calls[1].arguments[0]), 'https://api.example.test/health');
  await assert.rejects(request('https://api.example.test/health', {baseUrl:'https://api.example.test'}), TypeError);
  assert.equal(fetch.mock.calls.length, 2);
});

test('the browser uses its own origin when the caller supplies no API origin', async t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', {value:new URL('https://www.example.test/en'), configurable:true});
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'location', prior);
    else Reflect.deleteProperty(globalThis, 'location');
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({status:'ok'}));
  await request('/health');
  assert.equal(String(fetch.mock.calls[0].arguments[0]), 'https://www.example.test/health');
});

test('non-JSON upstream error pages (e.g., 502 HTML) return structured fallback instead of throwing SyntaxError', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html><body>502 Bad Gateway</body></html>', {
    status: 502,
    headers: {'content-type': 'text/html; charset=utf-8'},
  }));
  const res = await request('/v1/search/properties', {baseUrl: 'https://api.example.test'});
  assert.equal(res.status, 502);
  assert.equal(typeof res.data, 'object');
  assert.equal(/** @type {{status: number}} */ (res.data).status, 502);
});
