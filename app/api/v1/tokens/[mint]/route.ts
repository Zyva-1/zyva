import { route, json } from '@/lib/api/http';
import { ensureToken } from '@/lib/tokens';
import { getTokenPair } from '@/lib/market-data/dexscreener';
import { ZyvaError } from '@/types';
import { jupiterIcons } from '@/lib/market-data/jupiter-tokens';
import { query } from '@/lib/db';

export const GET = route<{ mint: string }>({ auth: false }, async ({ params }) => {
  const [token, pair] = await Promise.all([ensureToken(params.mint, { waitRisk: false }), getTokenPair(params.mint).catch(() => null)]);
  if (!pair) throw new ZyvaError('TOKEN_NOT_FOUND', 'No market found for this token', 404);
  // Some tokens have no logo on DexScreener: look it up on Jupiter, and remember it so this happens once.
  let logo: string | null = token.logo_url ?? pair.imageUrl ?? null;
  if (!logo) {
    logo = (await jupiterIcons([params.mint]).catch(() => new Map<string, string>())).get(params.mint) ?? null;
    if (logo) await query('UPDATE tokens SET logo_url=$2 WHERE id=$1 AND logo_url IS NULL', [token.id, logo]).catch(() => undefined);
  }
  return json({
    token: {
      mint: token.address, symbol: token.symbol, name: token.name, decimals: token.decimals, logo,
      verified: token.verified, blocked: token.blocked || token.risk_level === 'blocked',
      risk: { level: token.risk_level, ...(token.risk_detail ?? {}), checkedAt: token.risk_checked_at },
    },
    market: pair,
  });
});
