const development=process.env.NODE_ENV!=='production';
const csp=[
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'"+(development?" 'unsafe-eval'":"")+" https://accounts.google.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: http: https:",
  "connect-src 'self' http: https:"+(development?" ws: wss:":""),
  "worker-src 'self' blob:",
  "frame-src https://accounts.google.com https://challenges.cloudflare.com",
  "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

export default {
  poweredByHeader:false,
  async redirects() {return [{source:'/',destination:'/ar',permanent:false}];},
  async headers() {
    return [{source:'/:path*',headers:[
      {key:'Content-Security-Policy',value:csp},
      {key:'X-Frame-Options',value:'DENY'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(self)'},
      {key:'Cross-Origin-Opener-Policy',value:'same-origin-allow-popups'},
    ]}];
  },
};
