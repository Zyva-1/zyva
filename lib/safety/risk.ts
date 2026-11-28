import { PublicKey } from '@solana/web3.js';
import { env } from '@/lib/env';
import { connection } from '@/lib/solana/connection';
import { getQuote } from '@/lib/jupiter/client';
import { pumpCurveStatus } from '@/lib/venues/pumpfun';
import { USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';

/**
 * Token risk engine -> risk badge + hard block.
 * Signals: mint/freeze authority (read from chain ourselves), RugCheck report, GoPlus security,
 * and a sell-route check (a token you can buy but can't route a sell for is treated as a honeypot).
 * Hard block ONLY on confirmed honeypot / rug signals; everything else is a visible badge.
 */
export type RiskLevel = 'low' | 'medium' | 'high' | 'blocked';

export interface RiskReport {
  level: RiskLevel;
  reasons: string[];
  details: {
    mintAuthority: boolean | null;
    freezeAuthority: boolean | null;
    topHolderPct: number | null;
    rugcheckScore: number | null;
    sellRoute: boolean | null;
    goplus: Record<string, unknown> | null;
  };
}

export interface RiskInputs {
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  topHolderPct: number | null;
  rugcheckScore: number | null; // normalised 0..100, HIGHER = riskier
  rugged: boolean;
  sellRoute: boolean | null;
  goplusHoneypot: boolean | null;
  liquidityUsd: number | null;
}

/** Pure scoring function (unit tested). */
export function scoreRisk(i: RiskInputs): { level: RiskLevel; reasons: string[] } {
  const reasons: string[] = [];
  if (i.rugged) reasons.push('Flagged as rugged');
  if (i.goplusHoneypot) reasons.push('Flagged as honeypot');
  if (i.sellRoute === false && (i.liquidityUsd ?? 0) > 1000) reasons.push('No sell route found despite liquidity');
  if (reasons.length) return { level: 'blocked', reasons };

  let points = 0;
  if (i.mintAuthority) { points += 2; reasons.push('Mint authority is active (supply can be inflated)'); }
  if (i.freezeAuthority) { points += 2; reasons.push('Freeze authority is active (wallets can be frozen)'); }
  if ((i.topHolderPct ?? 0) > 50) { points += 3; reasons.push('Top holders control over 50% of supply'); }
  else if ((i.topHolderPct ?? 0) > 25) { points += 1; reasons.push('Top holders control over 25% of supply'); }
  if ((i.rugcheckScore ?? 0) >= 70) { points += 3; reasons.push('High RugCheck risk score'); }
  else if ((i.rugcheckScore ?? 0) >= 40) { points += 1; reasons.push('Elevated RugCheck risk score'); }
  if ((i.liquidityUsd ?? Infinity) < 10_000) { points += 2; reasons.push('Very low liquidity'); }
  if (i.sellRoute === null) { points += 1; reasons.push('Sell route not verified'); }

  const level: RiskLevel = points >= 5 ? 'high' : points >= 2 ? 'medium' : 'low';
  return { level, reasons };
}

async function authorities(mint: string): Promise<{ mintAuthority: boolean | null; freezeAuthority: boolean | null }> {
  try {
    const info = await connection().getParsedAccountInfo(new PublicKey(mint));
    const parsed: any = (info.value?.data as any)?.parsed?.info;
    if (!parsed) return { mintAuthority: null, freezeAuthority: null };
    return { mintAuthority: parsed.mintAuthority != null, freezeAuthority: parsed.freezeAuthority != null };
  } catch {
    return { mintAuthority: null, freezeAuthority: null };
  }
}

async function rugcheck(mint: string) {
  try {
    const res = await fetch(`${env.rugcheckUrl}/tokens/${mint}/report/summary`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const j = (await res.json()) as any;
    const risks: any[] = j.risks ?? [];
    return {
      score: typeof j.score_normalised === 'number' ? j.score_normalised : null,
      rugged: Boolean(j.rugged) || risks.some((r) => /rug/i.test(r.name ?? '') && r.level === 'danger'),
    };
  } catch {
    return null;
  }
}

async function goplus(mint: string) {
  try {
    const res = await fetch(`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${mint}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const j = (await res.json()) as any;
    return (j.result?.[mint] ?? null) as Record<string, any> | null;
  } catch {
    return null;
  }
}

async function hasSellRoute(mint: string, decimals: number, priceUsd: number | null): Promise<boolean | null> {
  try {
    // Sell simulation: can we route about $2 of the token back to USDC? (A dust amount has no route even on healthy tokens, which would wrongly block them.)
    const whole = priceUsd && priceUsd > 0 ? 2 / priceUsd : 1;
    const amount = BigInt(Math.max(1, Math.ceil(whole * 10 ** Math.min(decimals, 9))));
    await getQuote({ inputMint: mint, outputMint: USDC_MINT, amount: decimals > 9 ? amount * 10n ** BigInt(decimals - 9) : amount, slippageBps: 1000 });
    return true;
  } catch (e: any) {
    if (e?.code !== 'NO_ROUTE') return null;
    // A token still on Pump.fun's bonding curve has no Jupiter route yet. That is not a honeypot signal, so don't block it for that.
    return (await pumpCurveStatus(mint)) === 'live' ? null : false;
  }
}

export async function assessToken(mint: string, decimals: number, liquidityUsd: number | null, priceUsd: number | null = null): Promise<RiskReport> {
  if (mint === WSOL_MINT || mint === USDC_MINT) {
    return { level: 'low', reasons: [], details: { mintAuthority: null, freezeAuthority: null, topHolderPct: null, rugcheckScore: null, sellRoute: true, goplus: null } };
  }
  const [auth, rc, gp, sell] = await Promise.all([authorities(mint), rugcheck(mint), goplus(mint), hasSellRoute(mint, decimals, priceUsd)]);
  const topHolderPct = null as number | null;
  const inputs: RiskInputs = {
    ...auth, topHolderPct, rugcheckScore: rc?.score ?? null, rugged: rc?.rugged ?? false,
    sellRoute: sell, goplusHoneypot: gp ? gp.is_honeypot === '1' || gp.is_honeypot === 1 : null, liquidityUsd,
  };
  const { level, reasons } = scoreRisk(inputs);
  return { level, reasons, details: { mintAuthority: auth.mintAuthority, freezeAuthority: auth.freezeAuthority, topHolderPct, rugcheckScore: inputs.rugcheckScore, sellRoute: sell, goplus: gp } };
}
