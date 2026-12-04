import type { NextConfig } from 'next';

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
};

export default nextConfig;
