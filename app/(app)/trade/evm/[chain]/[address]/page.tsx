import type { Metadata } from 'next';
import { EvmTokenView } from '@/components/token/EvmTokenView';
import { EVM_ADDRESS, getEvmPair, isEvmTradeChain } from '@/lib/market-data/dexscreener';
import { CHAIN_NAME } from '@/lib/chains/evm-trade';

export async function generateMetadata({ params }: { params: Promise<{ chain: string; address: string }> }): Promise<Metadata> {
  const { chain, address } = await params;
  if (!isEvmTradeChain(chain) || !EVM_ADDRESS.test(address)) return { title: 'Coin' };
  const p = await getEvmPair(chain, address).catch(() => null);
  if (!p) return { title: 'Coin' };
  return { title: `${p.symbol} price & trade`, description: `${p.name} (${p.symbol}) on ${CHAIN_NAME[chain]}. Trade in a few taps on Zyva.`, openGraph: { title: `${p.symbol} on Zyva`, description: `${p.name} · $${p.priceUsd}`, images: p.imageUrl ? [p.imageUrl] : undefined } };
}

export default async function EvmTokenPage({ params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  return <EvmTokenView chain={chain} address={address} />;
}
