import type { NextConfig } from 'next';

const localGateway = process.env.LOCAL_SUPABASE_GATEWAY_URL?.trim();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['@react-pdf/renderer', 'mammoth', 'unpdf', 'razorpay'],
  outputFileTracingIncludes: {
    '/**': ['./src/assets/fonts/**/*'],
  },
  experimental: {
    cpus: 1,
    serverActions: {
      bodySizeLimit: '6mb',
    },
  },
  async rewrites() {
    if (!localGateway) return [];
    return [
      {
        source: '/supabase/:path*',
        destination: `${localGateway.replace(/\/$/, '')}/:path*`,
      },
    ];
  },
};

export default nextConfig;
