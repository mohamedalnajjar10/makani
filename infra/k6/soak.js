import http from 'k6/http';
import {check, sleep} from 'k6';

export const options = {
  vus: 50,
  duration: '2h',
  thresholds: {
    http_req_duration: ['p(95)<150'],
    http_req_failed: ['rate<0.005'],
  },
};

const API_URL = __ENV.API_URL || 'http://127.0.0.1:3002';

export default function () {
  const res = http.get(`${API_URL}/v1/search/properties?purpose=RENT&city=new-cairo`);
  check(res, {'status is 200': r => r.status === 200});
  sleep(0.5);
}
