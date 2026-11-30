import { PublicKey } from '@solana/web3.js';
import { query } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { getTokenPairs, getUsdPrice } from '@/lib/market-data/dexscreener';
import { DEPOSIT_ASSETS, WSOL_MINT, TOKEN_2022_PROGRAM } from '@/lib/solana/constants';
import { avgCostMicro, stateFromJson, unrealizedPnlMicro, aggregateStats } from '@/lib/pnl/engine';
import { formatUsdMicro } from '@/lib/fees/engine';
import { fromBaseUnits } from '@/lib/units';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

export async function chainBalances(address: string) {
  const conn = connection();
  const owner = new PublicKey(address);
  // Classic tokens and Token-2022 tokens (many newer memecoins) live under two different programs: read both, or half the wallet is invisible.
  const [lamports, classic, t22] = await Promise.all([
    conn.getBalance(owner),
    conn.getParsedTokenAccountsByOwner(owner, { programId: new PublicKey(TOKEN_PROGRAM) }),
    conn.getParsedTokenAccountsByOwner(owner, { programId: new PublicKey(TOKEN_2022_PROGRAM) }).catch(() => ({ value: [] as any[] })),
  ]);
  const byMint = new Map<string, bigint>();
  const token2022 = new Set<string>();   // mints that are Token-2022 (we can trade these, but cannot send them out yet)
  for (const [list, is22] of [[classic.value, false], [t22.value, true]] as const) {
    for (const a of list) {
      const info = (a.account.data as any).parsed.info;
      byMint.set(info.mint, (byMint.get(info.mint) ?? 0n) + BigInt(info.tokenAmount.amount));
      if (is22) token2022.add(info.mint);
    }
  }
  return { sol: BigInt(lamports), byMint, token2022 };
}

export async function buildPortfolio(userId: string, address: string) {
  // Chain balances, the SOL price and the saved positions are independent: fetch them together.
  const [{ sol, byMint }, solUsd, rows] = await Promise.all([
    chainBalances(address),
    getUsdPrice(WSOL_MINT).catch(() => 0),
    query<any>(
      `SELECT p.*, t.address AS mint, t.symbol, t.name, t.decimals, t.logo_url, t.risk_level
         FROM positions p JOIN tokens t ON t.id=p.token_id WHERE p.user_id=$1`, [userId]),
  ]);

  const balances = [
    { asset: 'SOL', mint: WSOL_MINT, amount: fromBaseUnits(sol, 9), usd: (Number(sol) / 1e9) * solUsd },
    ...(['USDC', 'USDT'] as const).map((a) => {
      const amt = byMint.get(DEPOSIT_ASSETS[a].mint) ?? 0n;
      return { asset: a, mint: DEPOSIT_ASSETS[a].mint, amount: fromBaseUnits(amt, 6), usd: Number(amt) / 1e6 };
    }),
  ];

  // SOL/USDC/USDT are already counted as balances: a saved position in one of them must not show or count twice
  const cashMints = new Set(balances.map((b) => b.mint));
  // one market-data request for every position (was one per position)
  const pairs = await getTokenPairs(rows.filter((r) => !cashMints.has(r.mint)).map((r) => r.mint)).catch(() => new Map());
  const states = rows.map((r) => stateFromJson(r.state, r.decimals));
  const positions = rows.map((r, i) => {
    if (cashMints.has(r.mint)) return null;
    const s = states[i];
    // Held qty comes from chain when available (transfers in/out), cost basis from our fills.
    const held = byMint.get(r.mint) ?? s.qty;
    const price = pairs.get(r.mint)?.priceUsd ?? 0;
    const priceMicro = BigInt(Math.round(price * 1e6));
    const view = held === s.qty ? s : { ...s, qty: held, costBasisUsdMicro: s.qty === 0n ? 0n : (s.costBasisUsdMicro * held) / s.qty };
    const valueMicro = (held * priceMicro) / 10n ** BigInt(r.decimals);
    return {
      mint: r.mint, symbol: r.symbol, name: r.name, logo: r.logo_url, risk: r.risk_level,
      qty: fromBaseUnits(held, r.decimals),
      priceUsd: price,
      valueUsd: formatUsdMicro(valueMicro),
      avgCostUsd: formatUsdMicro(avgCostMicro(view)),
      unrealizedPnlUsd: formatUsdMicro(unrealizedPnlMicro(view, priceMicro)),
      realizedPnlUsd: formatUsdMicro(s.realizedPnlUsdMicro),
      externalBasis: s.hasExternalBasis,
    };
  });

  const livePositions = positions.filter((p): p is NonNullable<typeof p> => p !== null);
  const stats = aggregateStats(states);
  const unrealized = livePositions.reduce((a, p) => a + Number(p.unrealizedPnlUsd), 0);
  return {
    balances,
    positions: livePositions.filter((p) => Number(p.qty) > 0 || Number(p.realizedPnlUsd) !== 0),
    totals: {
      balancesUsd: balances.reduce((a, b) => a + b.usd, 0),
      positionsUsd: livePositions.reduce((a, p) => a + Number(p.valueUsd), 0),
      realizedPnlUsd: formatUsdMicro(stats.realizedPnlUsdMicro),
      unrealizedPnlUsd: unrealized.toFixed(2),
      winRate: stats.winRateBps / 100,
      returnPct: stats.returnBps / 100,
      closedTrades: stats.closedCount,
    },
  };
}
