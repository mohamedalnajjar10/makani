import http from 'k6/http';
import {check, sleep} from 'k6';

export const options = {
  stages: [
    {duration: '30s', target: 50},
    {duration: '1m', target: 100},
    {duration: '30s', target: 0},
  ],
  thresholds: {
    http_req_duration: ['p(95)<150'],
    http_req_failed: ['rate<0.005'],
  },
};

const API_URL = __ENV.API_URL || 'http://127.0.0.1:3002';

const QUERIES = [
  `/v1/search/properties?q=${encodeURIComponent('شقة إيجار التجمع')}`,
  `/v1/search/properties?q=${encodeURIComponent('apartment new cairo')}`,
  '/v1/search/properties?purpose=RENT&district=fifth-settlement&sort=price_asc',
  '/v1/search/properties?purpose=RENT&furnishing=FURNISHED&sort=price_asc',
  '/v1/search/properties?purpose=RENT&rentPeriod=DAILY&isSeasonal=true&furnishing=FURNISHED',
  '/v1/search/facets?gov=cairo',
  '/v1/search/map-clusters?bbox=28.5,29.5,32.2,31.4&zoom=10',
];

export default function () {
  const path = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const simulatedIp = `10.55.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`;
  const res = http.get(`${API_URL}${path}`, {
    headers: {'CF-Connecting-IP': simulatedIp},
  });
  check(res, {
    'status is 200': r => r.status === 200,
    'latency < 150ms': r => r.timings.duration < 150,
  });
  sleep(0.2);
}
