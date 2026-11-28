import type { Metadata } from 'next';
import { TokenView } from '@/components/token/TokenView';
import { getTokenPair } from '@/lib/market-data/dexscreener';

// Server-rendered metadata so shared token links unfurl properly.
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const p = await getTokenPair(mint).catch(() => null);
  if (!p) return { title: 'Token' };
  return {
    title: `${p.symbol} price & trade`,
    description: `${p.name} (${p.symbol}) on Solana. Trade in one tap on Zyva.`,
    openGraph: { title: `${p.symbol} on Zyva`, description: `${p.name} · $${p.priceUsd}`, images: p.imageUrl ? [p.imageUrl] : undefined },
  };
}

export default async function TokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <TokenView mint={mint} />;
}
