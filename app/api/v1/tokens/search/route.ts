import { WRAPPED_MINTS } from '@/lib/solana/verified';
import { route, json } from '@/lib/api/http';
import { searchTokens, getTokenPair } from '@/lib/market-data/dexscreener';
import { jupiterSearch } from '@/lib/market-data/jupiter-tokens';
import { isValidSolanaAddress } from '@/lib/solana/guard';
import { CORE_TOKENS, isImpersonator } from '@/lib/solana/verified';

export const GET = route({ auth: false }, async ({ req }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  if (q.length < 2) return json({ results: [] });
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
  return json({ results: [...pinned, ...rest].filter((x: any) => !WRAPPED_MINTS.has(x.mint ?? x.address)).slice(0, 20) });
});
