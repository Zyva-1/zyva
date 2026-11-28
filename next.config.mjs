/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    const h = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      // Stops other sites from putting Zyva inside a frame to trick clicks (clickjacking). Privy's own frames sit inside our page, which this does not affect.
      { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
    ];
    if (process.env.NODE_ENV === 'production') h.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' });
    return [{ source: '/:path*', headers: h }];
  },
  serverExternalPackages: ['pg', 'ioredis', '@solana/web3.js'],
  // Privy optionally imports a Farcaster package we do not use; stub it so it stops warning on every compile.
  webpack: (config) => { config.resolve.alias = { ...config.resolve.alias, '@farcaster/mini-app-solana': false }; return config; },
};
export default nextConfig;
