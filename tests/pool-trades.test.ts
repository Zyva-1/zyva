import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPoolTrades } from '@/lib/market-data/geckoterminal';

const row = (from: string, to: string) => ({ id: 'x' + from, attributes: { block_timestamp: '2026-11-11T21:00:00Z', tx_hash: 'h', tx_from_address: 'T', from_token_address: from, to_token_address: to, from_token_amount: '10', to_token_amount: '500', price_from_in_usd: '1', price_to_in_usd: '0.02', volume_in_usd: '10' } });

describe('pool trades', () => {
  beforeEach(() => { (globalThis as any).__zyvaKV = undefined; });
  it('buy = our token on the receiving side, sell = on the sending side', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: [row('SOL', 'MINT'), row('MINT', 'SOL')] }) })));
    const t = await getPoolTrades('poolA', 'MINT');
    expect(t[0]).toMatchObject({ side: 'buy', tokenAmount: 500, priceUsd: 0.02 });
    expect(t[1]).toMatchObject({ side: 'sell', tokenAmount: 10, priceUsd: 1 });
    vi.unstubAllGlobals();
  });
});
