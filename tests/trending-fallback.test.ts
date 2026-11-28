import { describe, it, expect, vi, afterEach } from 'vitest';
import { getTrending } from '@/lib/market-data/geckoterminal';
import { kv } from '@/lib/redis';

const pool = { id: 'p1', attributes: { name: 'ABC / SOL', address: 'pool1', base_token_price_usd: '1', volume_usd: { h24: '10' }, reserve_in_usd: '5', price_change_percentage: { h24: '1', h1: '2' } },
  relationships: { base_token: { data: { id: 'solana_MintAAAA' } } } };
const ok = { ok: true, json: async () => ({ data: [pool], included: [{ id: 'solana_MintAAAA', attributes: { address: 'MintAAAA', symbol: 'ABC', name: 'Abc' } }] }) };

afterEach(() => vi.unstubAllGlobals());

describe('trending when the provider fails', () => {
  it('shows the last good list instead of an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok));
    const first = await getTrending('6h');
    expect(first[0].symbol).toBe('ABC');
    await kv().del('trend:solana:6h');                                   // the 30-second fresh copy has expired
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const again = await getTrending('6h');
    expect(again[0].symbol).toBe('ABC');
  });
  it('also survives a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok));
    await getTrending('24h');
    await kv().del('trend:solana:24h');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    expect((await getTrending('24h'))[0].symbol).toBe('ABC');
  });
  it('still reports an error when there is nothing saved to show', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(getTrending('5m')).rejects.toThrow(/busy/);
  });
});
