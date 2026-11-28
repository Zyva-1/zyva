import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { loadBalances } from '@/lib/chains/balances';

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const hex = (n: bigint) => '0x' + n.toString(16);
const ADDR = '0x1111111111111111111111111111111111111111';

function mock(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => handler(String(url), init)));
}
beforeEach(() => { delete (globalThis as any).__zyvaKV; }); // fresh cache for every test
afterEach(() => vi.unstubAllGlobals());

const prices = (url: string) => (url.includes('coingecko') ? ok({ ethereum: { usd: 3000 }, bitcoin: { usd: 100000 }, tron: { usd: 0.25 }, ripple: { usd: 2 }, cardano: { usd: 0.5 }, 'the-open-network': { usd: 5 }, aptos: { usd: 8 }, sui: { usd: 4 }, litecoin: { usd: 100 }, dogecoin: { usd: 0.2 } }) : null);

describe('multi-chain balances', () => {
  it('EVM: reads the native coin and tokens in one batch, with the right decimals and USD', async () => {
    mock((url, init) => {
      const p = prices(url); if (p) return p;
      const calls = JSON.parse(String(init?.body));
      expect(calls[0].method).toBe('eth_getBalance');
      expect(calls[1].params[0].data).toBe('0x70a08231' + ADDR.slice(2).padStart(64, '0'));
      return ok(calls.map((c: any) => ({ jsonrpc: '2.0', id: c.id, result: c.id === 0 ? hex(2n * 10n ** 18n) : c.id === 1 ? hex(150_000_000n) : '0x0' })));
    });
    const r = await loadBalances([{ chain: 'ethereum', address: ADDR }]);
    const eth = r.holdings.find((h) => h.symbol === 'ETH')!;
    const usdc = r.holdings.find((h) => h.symbol === 'USDC')!;
    expect(eth.amount).toBe(2); expect(eth.usd).toBe(6000);
    expect(usdc.amount).toBe(150); expect(usdc.usd).toBe(150); // stablecoin = $1
    expect(r.failed).toEqual([]);
  });

  it('Bitcoin, Tron, XRP, Cardano, TON, Sui, Aptos: each chain is parsed', async () => {
    mock((url, init) => {
      const p = prices(url); if (p) return p;
      if (url.includes('mempool.space')) return ok({ chain_stats: { funded_txo_sum: 150_000_000, spent_txo_sum: 50_000_000 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } });
      if (url.includes('trongrid')) return ok({ data: [{ balance: 4_000_000, trc20: [{ TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: '25000000' }, { TOTHERTOKEN: '9' }] }] });
      if (url.includes('xrplcluster')) return ok({ result: { account_data: { Balance: '12000000' } } });
      if (url.includes('koios')) return ok([{ balance: '7500000' }]);
      if (url.includes('toncenter')) return ok({ result: '3000000000' });
      if (url.includes('sui.io')) return ok({ data: { address: { balance: { totalBalance: JSON.parse(String(init?.body)).variables.c === '0x2::sui::SUI' ? '2000000000' : '1500000' } } } });
      if (url.includes('aptoslabs')) return ok(300_000_000);
      throw new Error('unexpected ' + url);
    });
    const r = await loadBalances([
      { chain: 'bitcoin', address: 'bc1qxyz' }, { chain: 'tron', address: 'TXyz' }, { chain: 'xrp', address: 'rXyz' }, { chain: 'cardano', address: 'addr1vxyz' },
      { chain: 'ton', address: 'UQxyz' }, { chain: 'sui', address: '0xabc' }, { chain: 'aptos', address: '0xdef' }]);
    const get = (c: string, s: string) => r.holdings.find((h) => h.chain === c && h.symbol === s)!;
    expect(get('bitcoin', 'BTC').amount).toBe(1);
    expect(get('bitcoin', 'BTC').usd).toBe(100000);
    expect(get('tron', 'TRX').amount).toBe(4);
    expect(get('tron', 'USDT').amount).toBe(25);
    expect(r.holdings.filter((h) => h.chain === 'tron').length).toBe(2); // the unknown token is ignored
    expect(get('xrp', 'XRP').amount).toBe(12);
    expect(get('cardano', 'ADA').amount).toBe(7.5);
    expect(get('ton', 'TON').amount).toBe(3);
    expect(get('sui', 'SUI').amount).toBe(2);
    expect(get('sui', 'USDC').amount).toBe(1.5);
    expect(get('aptos', 'APT').amount).toBe(3);
    expect(r.failed).toEqual([]);
  });

  it('a wallet nobody has used yet shows zero, not an error', async () => {
    mock((url) => {
      const p = prices(url); if (p) return p;
      if (url.includes('aptoslabs')) return new Response('{}', { status: 404 });
      if (url.includes('xrplcluster')) return ok({ result: { error: 'actNotFound' } });
      if (url.includes('koios')) return ok([]);
      throw new Error('unexpected ' + url);
    });
    const r = await loadBalances([{ chain: 'aptos', address: '0x1' }, { chain: 'xrp', address: 'rNew' }, { chain: 'cardano', address: 'addr1vnew' }]);
    expect(r.failed).toEqual([]);
    expect(r.holdings.map((h) => h.amount)).toEqual([0, 0, 0]);
  });

  it('one chain being down does not hide the others', async () => {
    mock((url) => {
      const p = prices(url); if (p) return p;
      if (url.includes('mempool.space')) return new Response('down', { status: 503 });
      if (url.includes('toncenter')) return ok({ result: '1000000000' });
      throw new Error('unexpected ' + url);
    });
    const r = await loadBalances([{ chain: 'bitcoin', address: 'bc1q' }, { chain: 'ton', address: 'UQ' }]);
    expect(r.failed).toEqual(['bitcoin']);
    expect(r.holdings.map((h) => h.symbol)).toEqual(['TON']);
  });

  it('if prices are unavailable the amounts still show (USD 0)', async () => {
    mock((url) => { if (url.includes('coingecko')) return new Response('rate limited', { status: 429 }); if (url.includes('toncenter')) return ok({ result: '2000000000' }); throw new Error('x'); });
    const r = await loadBalances([{ chain: 'ton', address: 'UQ2' }]);
    expect(r.holdings[0].amount).toBe(2);
    expect(r.holdings[0].usd).toBe(0);
  });
});
