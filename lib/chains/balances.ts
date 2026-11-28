import { kv } from '@/lib/redis';

/**
 * Read what a user's wallet holds on every chain except Solana (Solana is read by lib/portfolio.ts).
 * Free public endpoints, no API key needed. Every chain is read on its own with a short timeout, so one slow or down
 * chain never blocks the others: it is reported in `failed` and the rest still show.
 * Coins: the chain's own coin plus the main stablecoins/majors listed below. Anything else on the address is still safe
 * in the user's wallet, it just isn't listed here yet.
 */
export interface Holding { chain: string; symbol: string; name: string; amount: number; usd: number; contract?: string }

const TIMEOUT_MS = 8000;

async function http<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json', ...(init?.headers ?? {}) } });
  if (!r.ok) throw Object.assign(new Error(`${url} -> ${r.status}`), { status: r.status });
  return r.json() as Promise<T>;
}
const rpc = <T>(url: string, method: string, params: unknown[]) =>
  http<{ result?: T; error?: { message: string } }>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    .then((j) => { if (j.error) throw new Error(j.error.message); return j.result as T; });
const units = (raw: string | bigint | number, decimals: number) => Number(BigInt(raw)) / 10 ** decimals;

/** What each coin is called and how to price it (CoinGecko id). Stablecoins are priced at $1 without asking. */
const COINS: Record<string, { name: string; cg?: string }> = {
  ETH: { name: 'Ethereum', cg: 'ethereum' }, BNB: { name: 'BNB', cg: 'binancecoin' }, POL: { name: 'Polygon', cg: 'polygon-ecosystem-token' },
  AVAX: { name: 'Avalanche', cg: 'avalanche-2' }, BTC: { name: 'Bitcoin', cg: 'bitcoin' }, LTC: { name: 'Litecoin', cg: 'litecoin' },
  DOGE: { name: 'Dogecoin', cg: 'dogecoin' }, TRX: { name: 'Tron', cg: 'tron' }, TON: { name: 'Toncoin', cg: 'the-open-network' },
  SUI: { name: 'Sui', cg: 'sui' }, APT: { name: 'Aptos', cg: 'aptos' }, XRP: { name: 'XRP', cg: 'ripple' }, ADA: { name: 'Cardano', cg: 'cardano' },
  WBTC: { name: 'Wrapped Bitcoin', cg: 'bitcoin' }, LINK: { name: 'Chainlink', cg: 'chainlink' }, UNI: { name: 'Uniswap', cg: 'uniswap' }, SHIB: { name: 'Shiba Inu', cg: 'shiba-inu' },
  USDC: { name: 'USD Coin' }, USDT: { name: 'Tether' }, DAI: { name: 'Dai' },
};
const STABLE = new Set(['USDC', 'USDT', 'DAI']);

// ---------- EVM: one address, many networks. Public RPCs; token contracts are the official ones for each network ----------
export interface Tok { s: string; a: string; d: number }
export const EVM: Record<string, { rpc: string; native: string; tokens: Tok[] }> = {
  ethereum: { rpc: 'https://ethereum-rpc.publicnode.com', native: 'ETH', tokens: [
    { s: 'USDC', a: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', d: 6 }, { s: 'USDT', a: '0xdAC17F958D2ee523a2206206994597C13D831ec7', d: 6 },
    { s: 'DAI', a: '0x6B175474E89094C44Da98b954EedeAC495271d0F', d: 18 }, { s: 'WBTC', a: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', d: 8 },
    { s: 'LINK', a: '0x514910771AF9Ca656af840dff83E8264EcF986CA', d: 18 }, { s: 'UNI', a: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', d: 18 },
    { s: 'SHIB', a: '0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE', d: 18 }] },
  base: { rpc: 'https://base-rpc.publicnode.com', native: 'ETH', tokens: [
    { s: 'USDC', a: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', d: 6 }, { s: 'DAI', a: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', d: 18 }] },
  arbitrum: { rpc: 'https://arbitrum-one-rpc.publicnode.com', native: 'ETH', tokens: [
    { s: 'USDC', a: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', d: 6 }, { s: 'USDT', a: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', d: 6 },
    { s: 'DAI', a: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', d: 18 }] },
  optimism: { rpc: 'https://optimism-rpc.publicnode.com', native: 'ETH', tokens: [
    { s: 'USDC', a: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', d: 6 }, { s: 'USDT', a: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', d: 6 }] },
  polygon: { rpc: 'https://polygon-bor-rpc.publicnode.com', native: 'POL', tokens: [
    { s: 'USDC', a: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', d: 6 }, { s: 'USDT', a: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', d: 6 }] },
  bsc: { rpc: 'https://bsc-rpc.publicnode.com', native: 'BNB', tokens: [
    { s: 'USDT', a: '0x55d398326f99059fF775485246999027B3197955', d: 18 }, { s: 'USDC', a: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', d: 18 }] },
  avalanche: { rpc: 'https://avalanche-c-chain-rpc.publicnode.com', native: 'AVAX', tokens: [
    { s: 'USDC', a: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', d: 6 }, { s: 'USDT', a: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', d: 6 }] },
};

export async function evm(chain: string, address: string): Promise<Omit<Holding, 'usd'>[]> {
  const c = EVM[chain];
  const calls = [{ jsonrpc: '2.0', id: 0, method: 'eth_getBalance', params: [address, 'latest'] },
    ...c.tokens.map((t, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'eth_call', params: [{ to: t.a, data: '0x70a08231' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0') }, 'latest'] }))];
  const res = await http<{ id: number; result?: string; error?: unknown }[]>(c.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls) });
  const by = new Map(res.map((r) => [r.id, r]));
  const out: Omit<Holding, 'usd'>[] = [];
  const n = by.get(0);
  if (!n || n.error || typeof n.result !== 'string') throw new Error('rpc: no native balance');
  out.push({ chain, symbol: c.native, name: COINS[c.native].name, amount: units(n.result, 18) });
  c.tokens.forEach((t, i) => {
    const r = by.get(i + 1);
    if (r && !r.error && typeof r.result === 'string' && r.result.length > 2) out.push({ chain, symbol: t.s, name: COINS[t.s].name, amount: units(r.result, t.d), contract: t.a });
  });
  return out;
}

// ---------- Other chains: free public endpoints ----------
const one = (chain: string, symbol: string, amount: number): Omit<Holding, 'usd'>[] => [{ chain, symbol, name: COINS[symbol].name, amount }];
const notFound = (e: unknown) => (e as { status?: number })?.status === 404;

const OTHER: Record<string, (a: string) => Promise<Omit<Holding, 'usd'>[]>> = {
  async bitcoin(a) {
    const j = await http<{ chain_stats: { funded_txo_sum: number; spent_txo_sum: number }; mempool_stats: { funded_txo_sum: number; spent_txo_sum: number } }>(`https://mempool.space/api/address/${a}`);
    const sats = j.chain_stats.funded_txo_sum - j.chain_stats.spent_txo_sum + j.mempool_stats.funded_txo_sum - j.mempool_stats.spent_txo_sum;
    return one('bitcoin', 'BTC', sats / 1e8);
  },
  async litecoin(a) { return one('litecoin', 'LTC', (await http<{ final_balance: number }>(`https://api.blockcypher.com/v1/ltc/main/addrs/${a}/balance`)).final_balance / 1e8); },
  async dogecoin(a) { return one('dogecoin', 'DOGE', (await http<{ final_balance: number }>(`https://api.blockcypher.com/v1/doge/main/addrs/${a}/balance`)).final_balance / 1e8); },
  async tron(a) {
    const j = await http<{ data?: { balance?: number; trc20?: Record<string, string>[] }[] }>(`https://api.trongrid.io/v1/accounts/${a}`);
    const acc = j.data?.[0];
    const out = one('tron', 'TRX', (acc?.balance ?? 0) / 1e6);
    const tokens: Record<string, string> = { TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: 'USDT', TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8: 'USDC' };
    for (const m of acc?.trc20 ?? []) for (const [contract, raw] of Object.entries(m)) if (tokens[contract]) out.push({ chain: 'tron', symbol: tokens[contract], name: COINS[tokens[contract]].name, amount: units(raw, 6), contract });
    return out;
  },
  async ton(a) { return one('ton', 'TON', units((await http<{ result: string }>(`https://toncenter.com/api/v2/getAddressBalance?address=${encodeURIComponent(a)}`)).result, 9)); },
  async sui(a) {
    // Sui retired its public JSON-RPC; its GraphQL endpoint replaces it. Newer and older schema versions name the argument differently, so try both.
    const url = 'https://graphql.mainnet.sui.io/graphql';
    const usdc = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
    const bal = async (coin: string): Promise<number> => {
      let lastErr: unknown;
      for (const arg of ['coinType', 'type']) {
        try {
          const j = await http<{ data?: { address?: { balance?: { totalBalance: string } | null } | null }; errors?: { message: string }[] }>(url, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ query: `query($a: SuiAddress!, $c: String!){ address(address:$a){ balance(${arg}:$c){ totalBalance } } }`, variables: { a, c: coin } }),
          });
          if (j.errors?.length) { lastErr = new Error(j.errors[0].message); continue; }
          return Number(j.data?.address?.balance?.totalBalance ?? 0);
        } catch (e) { lastErr = e; }
      }
      throw lastErr;
    };
    const [s, u] = await Promise.all([bal('0x2::sui::SUI'), bal(usdc).catch(() => 0)]);
    return [...one('sui', 'SUI', s / 1e9), { chain: 'sui', symbol: 'USDC', name: COINS.USDC.name, amount: u / 1e6, contract: usdc }];
  },
  async aptos(a) {
    try { return one('aptos', 'APT', Number(await http<number>(`https://fullnode.mainnet.aptoslabs.com/v1/accounts/${a}/balance/0x1::aptos_coin::AptosCoin`)) / 1e8); }
    catch (e) { if (notFound(e)) return one('aptos', 'APT', 0); throw e; } // an address nobody has used yet does not exist on chain
  },
  async xrp(a) {
    let last = 'no answer';
    for (const url of ['https://xrplcluster.com/', 'https://s1.ripple.com:51234/']) {
      try {
        const res = await http<{ result?: { account_data?: { Balance: string }; error?: string; error_message?: string; status?: string } }>(url, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ method: 'account_info', params: [{ account: a, ledger_index: 'validated' }] }),
        });
        const r = res.result;
        if (r?.account_data) return one('xrp', 'XRP', units(r.account_data.Balance, 6));
        if (r?.error === 'actNotFound') return one('xrp', 'XRP', 0); // an address nobody has funded yet does not exist on the ledger
        last = JSON.stringify(res).slice(0, 200);
      } catch (e) { last = (e as Error).message; }
    }
    throw new Error(`xrp: unexpected answer ${last}`);
  },
  async cardano(a) {
    const j = await http<{ balance: string }[]>('https://api.koios.rest/api/v1/address_info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ _addresses: [a] }) });
    return one('cardano', 'ADA', units(j[0]?.balance ?? '0', 6));
  },
};

export const SUPPORTED_BALANCE_CHAINS = [...Object.keys(EVM), ...Object.keys(OTHER)];

// ---------- Prices ----------
export async function pricesUsd(symbols: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(symbols.filter((s) => !STABLE.has(s)).map((s) => COINS[s]?.cg).filter(Boolean) as string[])].sort();
  const px: Record<string, number> = {};
  if (ids.length) {
    const key = `px:cg:${ids.join(',')}`;
    let table: Record<string, { usd?: number }> | null = null;
    try { const hit = await kv().get(key); if (hit) table = JSON.parse(hit); } catch { /* cache is optional */ }
    if (!table) {
      try {
        table = await http<Record<string, { usd?: number }>>(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`);
        try { await kv().set(key, JSON.stringify(table), 60); } catch { /* ignore */ }
      } catch { table = {}; }
    }
    for (const s of symbols) { const id = COINS[s]?.cg; if (id && table[id]?.usd) px[s] = table[id].usd!; }
  }
  for (const s of symbols) if (STABLE.has(s)) px[s] = 1;
  return px;
}

// ---------- Put it together ----------
export interface WalletRef { chain: string; address: string }
export interface BalanceResult { holdings: Holding[]; failed: string[] }

export async function loadBalances(wallets: WalletRef[]): Promise<BalanceResult> {
  const failed: string[] = [];
  const settled = await Promise.all(wallets.filter((w) => w.chain in EVM || w.chain in OTHER).map(async (w) => {
    const ck = `bal:${w.chain}:${w.address}`;
    try {
      try { const hit = await kv().get(ck); if (hit) return JSON.parse(hit) as Omit<Holding, 'usd'>[]; } catch { /* cache is optional */ }
      const rows = w.chain in EVM ? await evm(w.chain, w.address) : await OTHER[w.chain](w.address);
      try { await kv().set(ck, JSON.stringify(rows), 20); } catch { /* ignore */ }
      return rows;
    } catch (e) { console.warn(`[balances] ${w.chain} failed:`, (e as Error).message); failed.push(w.chain); return []; }
  }));
  const rows = settled.flat();
  const px = await pricesUsd(rows.map((r) => r.symbol));
  const holdings = rows.map((r) => ({ ...r, usd: r.amount * (px[r.symbol] ?? 0) }));
  return { holdings, failed };
}
