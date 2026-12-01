import type { MetadataRoute } from 'next';

const RAW = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
const SITE = /^https?:\/\//i.test(RAW) ? RAW : `https://${RAW}`;

/** Tells search engines what to list: the public pages yes, accounts and the API no. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/home', '/wallet', '/assets', '/settings', '/login'] }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
