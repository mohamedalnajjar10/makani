export default {
  async redirects() {
    return [{source: '/', destination: '/ar', permanent: false}];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'},
        ],
      },
    ];
  },
};
