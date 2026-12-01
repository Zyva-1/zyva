import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';

// tolerate a missing https:// so a typo in the setting can never break the build
const RAW = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
const SITE = /^https?:\/\//i.test(RAW) ? RAW : `https://${RAW}`;
const SHARE = { images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Zyva: follow the best traders, trade in one tap' }] };
export const metadata: Metadata = {
  metadataBase: new URL(SITE),   // makes the share-image link absolute, which X, Telegram and WhatsApp need
  title: { default: 'Zyva — social crypto trading', template: '%s · Zyva' },
  openGraph: { type: 'website', siteName: 'Zyva', title: 'Zyva: trade crypto in one tap, follow the traders who win', description: 'Non-custodial social crypto trading. Trade memecoins in one tap and see every fee before you confirm.', ...SHARE },
  twitter: { card: 'summary_large_image', title: 'Zyva: trade crypto in one tap, follow the traders who win', description: 'Non-custodial social crypto trading. Trade memecoins in one tap and see every fee before you confirm.', images: ['/og.png'] },
  manifest: '/manifest.webmanifest',
  alternates: { canonical: '/' },
  keywords: ['social crypto trading', 'copy trading', 'memecoin trading app', 'trade memecoins', 'Solana memecoins', 'non-custodial wallet', 'follow top crypto traders', 'Zyva'],
  robots: { index: true, follow: true },
  icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
  description: 'Trade memecoins in one tap, track your PnL, and follow verified traders.',
};
// Every page depends on runtime auth/env, so never prerender at build time.
export const dynamic = 'force-dynamic';
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#04061a' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Urbanist:wght@300;400;500;600;700;800&display=swap" />
      </head>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org', '@type': 'Organization', name: 'Zyva', url: SITE, logo: `${SITE}/icon-512.png`,
          description: 'Non-custodial social crypto trading. Trade memecoins in one tap and follow traders whose results come from real on-chain fills.',
          sameAs: ['https://x.com/tradewithzyva'],
        }) }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
