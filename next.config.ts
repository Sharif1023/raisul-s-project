import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingIncludes: {'/api/**/*':['./server/data/*.mmdb'] },
  images: { minimumCacheTTL: 86400, qualities:[75,85], localPatterns: [{pathname:'/api/media/*',search:''},{pathname:'/assets/**',search:''}] },
  async redirects() {
    return [
      {source:'/admin/security-center',destination:'/admin#account/2fa',permanent:false},
      {source:'/admin/security',destination:'/admin#account/2fa',permanent:false},
      {source:'/facebook-ads',destination:'/facebook-ads-2',permanent:true},
      {source:'/services/facebook-ads',destination:'/facebook-ads-2',permanent:true},
      {source:'/services/google-ads',destination:'/google-ads',permanent:true},
      {source:'/services/web-analytics',destination:'/web-analytics',permanent:true},
    ];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }, {
      source:'/assets/:path*',
      headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}],
    }];
  },
};
export default config;
