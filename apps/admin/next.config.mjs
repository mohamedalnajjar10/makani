const development = process.env.NODE_ENV !== 'production';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (development ? " 'unsafe-eval'" : '') + ' https://accounts.google.com https://challenges.cloudflare.com',
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:" + (development ? ' http:' : ''),
  "connect-src 'self' https:" + (development ? ' http: ws: wss:' : ''),
  "worker-src 'self' blob:",
  'frame-src https://accounts.google.com https://challenges.cloudflare.com',
  "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

const securityHeaders = [
  {key: 'Content-Security-Policy', value: csp},
  {key: 'X-Frame-Options', value: 'DENY'},
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()'},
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
