import http from 'k6/http';
import {check, sleep} from 'k6';

export const options = {
  stages: [
    {duration: '30s', target: 40},
    {duration: '1m', target: 80},
    {duration: '30s', target: 0},
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.005'],
  },
};

const WEB_URL = __ENV.WEB_URL || 'http://127.0.0.1:3000';

const ROUTES = [
  '/ar',
  '/en',
  '/ar/rent',
  '/ar/sale/apartments',
  '/ar/rent/apartments/cairo/new-cairo/fifth-settlement',
  '/ar/property/EG-10492/furnished-3br-apartment-fifth-settlement',
];

export default function () {
  const path = ROUTES[Math.floor(Math.random() * ROUTES.length)];
  const simulatedIp = `10.58.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`;
  const res = http.get(`${WEB_URL}${path}`, {
    headers: {'CF-Connecting-IP': simulatedIp},
  });
  check(res, {
    'status is 200': r => r.status === 200,
  });
  sleep(0.3);
}
