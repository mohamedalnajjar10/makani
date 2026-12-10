import http from 'k6/http';
import encoding from 'k6/encoding';
import crypto from 'k6/crypto';
import {check, sleep} from 'k6';
import {Trend} from 'k6/metrics';

const mediaReadyDuration = new Trend('makani_media_ready_ms', true);

export const options = {
  scenarios: {
    create_listing: {
      executor: 'per-vu-iterations',
      vus: Number(__ENV.VUS || 2),
      iterations: Number(__ENV.ITERATIONS || 2),
      maxDuration: __ENV.MAX_DURATION || '3m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.005'],
    makani_media_ready_ms: ['p(95)<30000'],
  },
};

const API_URL = (__ENV.API_URL || 'http://127.0.0.1:3502').replace(/\/$/, '');
const LISTER_EMAIL = __ENV.LISTER_EMAIL || 'k6-lister@example.test';
const LISTER_PASSWORD = __ENV.LISTER_PASSWORD || 'MakaniPhase5K6Password!123';
const PHOTO_COUNT = Number(__ENV.PHOTO_COUNT || 8);
const WAIT_FOR_READY = (__ENV.WAIT_FOR_READY || '1') !== '0';
const S3_REWRITE_HOST = __ENV.S3_REWRITE_HOST || '';
const GOV_ID = Number(__ENV.GOV_ID || 1);
const CITY_ID = Number(__ENV.CITY_ID || 17);
const DISTRICT_ID = Number(__ENV.DISTRICT_ID || 140);

// Valid 1x1 RGB PNG fixture (67 bytes) decoded into binary for real presigned S3/MinIO uploads.
const BASE_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
const BASE_PNG_BYTES = encoding.b64decode(BASE_PNG_B64, 'std', 'b');
const BASE_PNG_SHA256 = crypto.sha256(BASE_PNG_BYTES, 'hex');

function uuid() {
  const hex = crypto.hexEncode(crypto.randomBytes(16));
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function rewriteS3Url(url) {
  if (!S3_REWRITE_HOST) return {url, headers: {}};
  const match = /^(https?:\/\/)([^/]+)(\/.*)$/.exec(url);
  if (!match) return {url, headers: {}};
  return {
    url: `${match[1]}${S3_REWRITE_HOST}${match[3]}`,
    headers: {Host: match[2]},
  };
}

export default function () {
  const loginRes = http.post(
    `${API_URL}/v1/auth/login`,
    JSON.stringify({email: LISTER_EMAIL, password: LISTER_PASSWORD, platform: 'WEB'}),
    {headers: {'Content-Type': 'application/json'}},
  );
  const loginOk = check(loginRes, {'login 200': r => r.status === 200});
  if (!loginOk) return;

  const {accessToken} = loginRes.json();
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Create draft
  const draftRes = http.post(
    `${API_URL}/v1/me/properties`,
    JSON.stringify({purpose: 'RENT', categoryId: 1}),
    {headers: {...authHeaders, 'Idempotency-Key': uuid()}},
  );
  if (!check(draftRes, {'create draft 201': r => r.status === 201})) return;
  const draft = draftRes.json();
  const revisionId = draft.editor.id;

  // 2. Upload 8 photos via presigned PUT + complete
  const uploadStart = Date.now();
  const mediaIds = [];
  for (let i = 0; i < PHOTO_COUNT; i++) {
    const intentRes = http.post(
      `${API_URL}/v1/me/properties/${draft.id}/photos`,
      JSON.stringify({
        revisionId,
        mime: 'image/png',
        bytes: BASE_PNG_BYTES.byteLength,
        sha256: BASE_PNG_SHA256,
      }),
      {headers: authHeaders},
    );
    if (!check(intentRes, {'photo intent 201': r => r.status === 201})) return;
    const intent = intentRes.json();

    const target = rewriteS3Url(intent.presignedPutUrl);
    const putRes = http.put(target.url, BASE_PNG_BYTES, {
      headers: {...intent.requiredHeaders, ...target.headers},
    });
    if (!check(putRes, {'presigned PUT 200': r => r.status === 200})) return;

    const completeRes = http.post(
      `${API_URL}/v1/me/properties/${draft.id}/photos/${intent.mediaId}/complete`,
      null,
      {headers: {Authorization: `Bearer ${accessToken}`}},
    );
    if (!check(completeRes, {'photo complete 201': r => r.status === 201})) return;
    mediaIds.push(intent.mediaId);
  }

  // 3. Wait for media worker to produce READY variants (<= 30s SLA per §20.3)
  if (WAIT_FOR_READY) {
    let allReady = false;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const detailRes = http.get(`${API_URL}/v1/me/properties/${draft.id}`, {
        headers: {Authorization: `Bearer ${accessToken}`},
      });
      if (detailRes.status === 200) {
        const media = detailRes.json().media || [];
        const readyCount = media.filter(m => mediaIds.includes(m.id) && m.status === 'READY').length;
        if (readyCount === mediaIds.length) {
          allReady = true;
          break;
        }
      }
      sleep(0.5);
    }
    mediaReadyDuration.add(Date.now() - uploadStart);
    if (!check({allReady}, {'all 8 photos READY within 30s': v => v.allReady})) return;
  }

  // 4. Save full draft content with photos
  const patchRes = http.patch(
    `${API_URL}/v1/me/properties/${draft.id}`,
    JSON.stringify({
      version: draft.version,
      revisionId,
      photos: mediaIds,
      content: {
        title: `شقة اختبار الأداء ${__VU}-${__ITER} في التجمع الخامس`,
        titleEn: `K6 Load Test Apartment ${__VU}-${__ITER} Fifth Settlement`,
        description: 'إعلان اصطناعي لاختبار إنشاء مسودة ورفع 8 صور وإرسالها للمراجعة وفق القسم 20.3.',
        location: {
          governorateId: GOV_ID,
          cityId: CITY_ID,
          districtId: DISTRICT_ID,
          precision: 'APPROXIMATE',
          pin: {lat: 30.0085, lng: 31.4912},
        },
        areaSqm: 145,
        attributes: {bedrooms: 3, floor: 2},
        amenities: [],
        priceEgp: '18500',
        rentPeriod: 'MONTHLY',
        payment: 'CASH',
      },
    }),
    {headers: authHeaders},
  );
  if (!check(patchRes, {'patch draft 200': r => r.status === 200})) return;
  const saved = patchRes.json();

  // 5. Submit for review
  const submitRes = http.post(
    `${API_URL}/v1/me/properties/${draft.id}/actions`,
    JSON.stringify({version: saved.version, action: 'SUBMIT'}),
    {headers: authHeaders},
  );
  check(submitRes, {'submit listing 201': r => r.status === 201});
}
