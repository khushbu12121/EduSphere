/** The browser talks to one origin; Next proxies /api to Express, so the refresh cookie stays SameSite=Strict. */
const api = process.env.API_URL ?? 'http://localhost:4000';

export default {
  output: 'standalone',
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ] }];
  },
};
