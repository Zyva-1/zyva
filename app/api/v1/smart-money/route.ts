import { route, json } from '@/lib/api/http';
import { activeSignals } from '@/lib/smart/signal';

/** Tokens that several trusted wallets bought recently. Wallet addresses are never exposed, only counts and labels the admin chose. */
export const GET = route({ auth: false }, async () => {
  const rows = await activeSignals(6, 12);
  return json({ items: rows.map((r: any) => ({ mint: r.mint, symbol: r.symbol, logo: r.logo_url, wallets: r.wallets, usd: Math.round(Number(r.usd)), lastAt: r.last_at, who: r.who ?? [] })), disclaimer: 'Information only. Following other wallets can lose money. Not financial advice.' });
});
