import http from 'k6/http';
import {check} from 'k6';

export const options = {
  stages: [
    {duration: '10s', target: 20},
    {duration: '30s', target: 200},
    {duration: '20s', target: 0},
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
  },
};

const API_URL = __ENV.API_URL || 'http://127.0.0.1:3002';
const TARGET_REF = __ENV.TARGET_REF || 'EG-10492';

export default function () {
  const simulatedIp = `10.57.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`;
  const res = http.get(`${API_URL}/v1/search/properties/${TARGET_REF}`, {
    headers: {'CF-Connecting-IP': simulatedIp},
  });
  check(res, {'status is 200': r => r.status === 200});
}
