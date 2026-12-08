import { isWrapped } from '@/lib/solana/verified';
import { route, json } from '@/lib/api/http';
import { searchTokens, getTokenPair, searchEvmTokens, getEvmPair, EVM_ADDRESS } from '@/lib/market-data/dexscreener';
import { enabledTradeChains, buyBlocker } from '@/lib/chains/evm-trade';
import { jupiterSearch } from '@/lib/market-data/jupiter-tokens';
import { isValidSolanaAddress } from '@/lib/solana/guard';
import { CORE_TOKENS, isImpersonator } from '@/lib/solana/verified';

export const GET = route({ auth: false }, async ({ req }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  if (q.length < 2) return json({ results: [] });
  // Base, Ethereum and BNB Chain coins (only for callers that ask, and only for networks an admin has switched on)
  const wantEvm = req.nextUrl.searchParams.get('chains') === '1';
  const evmChains = wantEvm ? await enabledTradeChains().catch(() => []) : [];
  if (wantEvm && EVM_ADDRESS.test(q)) {
    const found = (await Promise.all(evmChains.map((c) => getEvmPair(c, q, 3000).catch(() => null)))).filter(Boolean);
    return json({ results: found });
  }
  const evmPromise = evmChains.length ? searchEvmTokens(q, evmChains).catch(() => []) : Promise.resolve([]);
  if (isValidSolanaAddress(q)) {
    // Ask DexScreener and Jupiter at the same time and take whichever finds the token first (before: one after the other, up to ~9 s).
    const first = <T,>(ps: Promise<T | null>[]) => new Promise<T | null>((res) => { let left = ps.length; for (const x of ps) x.then((v) => (v ? res(v) : --left || res(null)), () => --left || res(null)); });
    const p = await first([
      getTokenPair(q, { fallback: false, timeoutMs: 3000 }),
      jupiterSearch(q).then((r) => r.find((x) => x.mint === q) ?? null),
    ]);
    return json({ results: p ? [p] : [] });
  }
  const [ds, jup] = await Promise.all([searchTokens(q).catch(() => []), jupiterSearch(q)]);
  const seen = new Set(ds.map((x) => x.mint));
  const all = [...ds, ...jup.filter((x) => !seen.has(x.mint))];
  const clean = all.filter((x: any) => !isImpersonator(x));
  const qn = q.toUpperCase();
  const pinned = CORE_TOKENS.filter((c) => c.symbol === qn || c.name.toUpperCase().includes(qn))
    .map((c) => { const live: any = clean.find((x: any) => x.mint === c.mint); return { ...(live ?? {}), ...c, imageUrl: live?.imageUrl ?? null, priceUsd: live?.priceUsd ?? null, verified: true }; });
  const rest = clean.filter((x: any) => !pinned.some((p) => p.mint === x.mint));
  // Jupiter-verified tokens next, everything else after (still ordered by liquidity from the source)
  rest.sort((a: any, b: any) => Number(!!b.verified) - Number(!!a.verified));
  const solana = [...pinned, ...rest].filter((x: any) => !isWrapped(x)).slice(0, 20);
  if (!evmChains.length) return json({ results: solana });
  // coins from the other networks go after the best Solana matches, skipping wrapped copies and coins with almost no money behind them
  const evm = (await evmPromise).filter((x) => !buyBlocker(x, { checked: false, honeypot: false, cannotSell: false, buyTax: null, sellTax: null, notes: [] })).slice(0, 8);
  return json({ results: [...solana.slice(0, 12), ...evm] });
});
