import type { NextConfig } from 'next';

const FISC_API_INTERNAL_URL =
  process.env.FISC_API_INTERNAL_URL ??
  process.env.API_INTERNAL_URL ??
  (process.env.NODE_ENV === 'production'
    ? 'https://bpori.onrender.com'
    : 'http://localhost:4005');

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      {
        source: '/auth-callback.html',
        destination: '/auth-callback',
        permanent: false,
      },
      {
        source: '/reset-password.html',
        destination: '/reset-password',
        permanent: false,
      },
      {
        source: '/dashboard.html',
        destination: '/dashboard',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/fisc/:path*',
        destination: `${FISC_API_INTERNAL_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
