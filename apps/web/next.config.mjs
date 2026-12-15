const development = process.env.NODE_ENV !== 'production';
const apiOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_API_URL ? new URL(process.env.NEXT_PUBLIC_API_URL).origin : '';
  } catch {
    return '';
  }
})();
// Direct browser uploads to local object storage need an explicit HTTP origin.
const uploadEndpoint = process.env.PROPERTY_S3_ENDPOINT;
const uploadOrigin = uploadEndpoint ? new URL(uploadEndpoint) : null;
const localUpload = uploadOrigin?.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(uploadOrigin.hostname)
  ? ' ' + uploadOrigin.origin : '';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (development ? " 'unsafe-eval'" : '') + ' https://accounts.google.com https://challenges.cloudflare.com',
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:" + (development ? ' http:' : (apiOrigin.startsWith('http://') ? ` ${apiOrigin}` : '') + localUpload),
  "connect-src 'self' https:" + (development ? ' http: ws: wss:' : (apiOrigin.startsWith('http://') ? ` ${apiOrigin}` : '') + localUpload),
  "worker-src 'self' blob:",
  'frame-src https://accounts.google.com https://challenges.cloudflare.com',
  "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

const securityHeaders = [
  {key: 'Content-Security-Policy', value: csp},
  {key: 'X-Frame-Options', value: 'DENY'},
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)'},
  {key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'},
  ...(development ? [] : [{key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains'}]),
];

export default {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    '/maplibre-gl-worker.mjs': ['../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', './node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'],
  },
  async headers() {
    return [{source: '/:path*', headers: securityHeaders}];
  },
};
