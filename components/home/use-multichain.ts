'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';

export interface ChainHolding { chain: string; symbol: string; name: string; amount: number; usd: number }
export interface Multichain { holdings: ChainHolding[]; failed: string[]; totalUsd: number }

/** Holdings on every chain except Solana (Bitcoin, Ethereum and the EVM networks, Tron, TON, Sui, ...). Refreshes every 30s. */
export function useMultichain() {
  return useQuery({ queryKey: ['multichain'], queryFn: () => api<Multichain>('/wallet/balances'), staleTime: 15_000, refetchInterval: 30_000, retry: false });
}
