import type { MetadataRoute } from 'next';

const RAW = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
const SITE = /^https?:\/\//i.test(RAW) ? RAW : `https://${RAW}`;

/** The public pages search engines should list. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE}/support`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${SITE}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ];
}
