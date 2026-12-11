import http from 'k6/http';
import {check, sleep} from 'k6';

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '2h',
  thresholds: {
    http_req_duration: ['p(95)<150'],
    http_req_failed: ['rate<0.005'],
  },
};

const API_URL = __ENV.API_URL || 'http://127.0.0.1:3002';

export default function () {
  const simulatedIp = `10.56.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`;
  const res = http.get(`${API_URL}/v1/search/properties?purpose=RENT&city=new-cairo`, {
    headers: {'CF-Connecting-IP': simulatedIp},
  });
  check(res, {'status is 200': r => r.status === 200});
  sleep(0.5);
}
