import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ensureToken } from '@/lib/tokens';
import { getTokenPairs } from '@/lib/market-data/dexscreener';
import { ZyvaError } from '@/types';

const MAX = 200;

export const GET = route({}, async ({ user }) => {
  const rows = await query<any>(
    `SELECT t.address AS mint, t.symbol, t.name, t.logo_url, t.risk_level, w.sort_order
       FROM watchlist_items w JOIN tokens t ON t.id=w.token_id WHERE w.user_id=$1 ORDER BY w.sort_order, w.added_at`, [user.id]);
  const pairs = await getTokenPairs(rows.map((r) => r.mint)).catch(() => new Map());
  const items = rows.map((r) => {
    const p = pairs.get(r.mint) ?? null;
    return { ...r, priceUsd: p?.priceUsd ?? null, change1h: p?.change.h1 ?? null, change24h: p?.change.h24 ?? null,
      marketCap: p?.marketCap ?? null, volume24h: p?.volume24h ?? null, liquidityUsd: p?.liquidityUsd ?? null };
  });
  return json({ items, max: MAX });
});

const Add = z.object({ mint: z.string().min(32).max(44) });

export const POST = route({}, async ({ req, user }) => {
  const { mint } = Add.parse(await req.json());
  const token = await ensureToken(mint);
  const c = await one<{ n: string }>('SELECT count(*) AS n FROM watchlist_items WHERE user_id=$1', [user.id]);
  if (Number(c?.n) >= MAX) throw new ZyvaError('WATCHLIST_FULL', `Watchlist is limited to ${MAX} tokens`, 409);
  await query(
    `INSERT INTO watchlist_items (user_id, token_id, sort_order)
     VALUES ($1,$2,(SELECT COALESCE(MAX(sort_order),0)+1 FROM watchlist_items WHERE user_id=$1)) ON CONFLICT DO NOTHING`,
    [user.id, token.id]);
  return json({ ok: true }, { status: 201 });
});

export const DELETE = route({}, async ({ req, user }) => {
  const mint = req.nextUrl.searchParams.get('mint');
  if (!mint) throw new ZyvaError('VALIDATION_ERROR', 'mint is required', 422);
  await query(`DELETE FROM watchlist_items WHERE user_id=$1 AND token_id=(SELECT id FROM tokens WHERE address=$2)`, [user.id, mint]);
  return json({ ok: true });
});
