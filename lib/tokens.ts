import { memo } from '@/lib/mcache';
import { PublicKey } from '@solana/web3.js';
import { one, query } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { getTokenPair } from '@/lib/market-data/dexscreener';
import { assessToken } from '@/lib/safety/risk';
import { USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';
import { isValidSolanaAddress } from '@/lib/solana/guard';
import { ZyvaError } from '@/types';

export interface TokenRow {
  id: string; chain_id: string; address: string; symbol: string; name: string; decimals: number;
  logo_url: string | null; risk_level: 'unknown' | 'low' | 'medium' | 'high' | 'blocked';
  risk_detail: any; risk_checked_at: string | null; verified: boolean; blocked: boolean;
}

const RISK_TTL_MS = 60 * 60 * 1000; // refreshed hourly

async function fetchDecimals(mint: string): Promise<number> {
  const info = await connection().getParsedAccountInfo(new PublicKey(mint));
  const d = (info.value?.data as any)?.parsed?.info?.decimals;
  if (typeof d !== 'number') throw new ZyvaError('TOKEN_NOT_FOUND', 'Not a valid SPL token mint', 404);
  return d;
}

/** Load a token, creating it on first sight and (re)running the risk engine when stale. */
const refreshing = new Set<string>();
/** `waitRisk: false` is for pages that only display the token: a stale safety check is refreshed in the background instead of making the page wait for RugCheck and GoPlus. Trading always waits. */
export async function ensureToken(mint: string, opts: { waitRisk?: boolean } = {}): Promise<TokenRow> {
  if (!isValidSolanaAddress(mint)) throw new ZyvaError('TOKEN_NOT_FOUND', 'Invalid token address', 404);
  let row = await memo(`tok:${mint}`, 5000, () => one<TokenRow>('SELECT * FROM tokens WHERE chain_id=$1 AND address=$2', ['solana', mint]));

  if (!row) {
    const [decimals, pair] = await Promise.all([fetchDecimals(mint), getTokenPair(mint).catch(() => null)]);
    const verified = mint === WSOL_MINT || mint === USDC_MINT;
    row = await one<TokenRow>(
      `INSERT INTO tokens (chain_id, address, symbol, name, decimals, logo_url, verified)
       VALUES ('solana',$1,$2,$3,$4,$5,$6)
       ON CONFLICT (chain_id, address) DO UPDATE SET symbol = EXCLUDED.symbol RETURNING *`,
      [mint, pair?.symbol ?? mint.slice(0, 4), pair?.name ?? 'Unknown token', decimals, pair?.imageUrl ?? null, verified],
    );
  }
  if (!row) throw new ZyvaError('TOKEN_NOT_FOUND', 'Token not found', 404);

  const stale = !row.risk_checked_at || Date.now() - new Date(row.risk_checked_at).getTime() > RISK_TTL_MS;
  if (stale && opts.waitRisk === false && row.risk_checked_at) {
    // Already checked once before: show the page now with the last result, and refresh the check without making anyone wait.
    if (!refreshing.has(mint)) { refreshing.add(mint); ensureToken(mint).catch(() => undefined).finally(() => refreshing.delete(mint)); }
    return row;
  }
  if (stale) {
    const pair = await getTokenPair(mint).catch(() => null);
    const report = await assessToken(mint, row.decimals, pair?.liquidityUsd ?? null, pair?.priceUsd ?? null);
    row = (await one<TokenRow>(
      `UPDATE tokens SET risk_level=$2, risk_detail=$3, risk_checked_at=now(),
              logo_url = COALESCE(logo_url, $4)
        WHERE id=$1 RETURNING *`,
      [row.id, report.level, JSON.stringify({ reasons: report.reasons, ...report.details }), pair?.imageUrl ?? null],
    ))!;
  }
  return row;
}

export async function getTokenById(id: string): Promise<TokenRow | null> {
  return one<TokenRow>('SELECT * FROM tokens WHERE id=$1', [id]);
}

export async function upsertTokenBasic(mint: string, symbol: string, name: string, decimals: number, logo: string | null) {
  await query(
    `INSERT INTO tokens (chain_id,address,symbol,name,decimals,logo_url) VALUES ('solana',$1,$2,$3,$4,$5)
     ON CONFLICT (chain_id,address) DO NOTHING`,
    [mint, symbol, name, decimals, logo],
  );
}
