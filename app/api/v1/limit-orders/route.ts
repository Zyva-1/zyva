import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { assertFeatureOn } from '@/lib/killswitch';
import { createLimitOrders, listLimitOrders } from '@/lib/limit/engine';
import { KINDS } from '@/lib/limit/rules';

const Item = z.object({
  kind: z.enum(KINDS as [string, ...string[]]),
  triggerPriceUsd: z.number().positive().finite(),
  amountUsd: z.number().positive().max(1_000_000).optional(),
  percent: z.number().int().min(1).max(100).optional(),
});
const Body = z.object({
  mint: z.string().min(32).max(44),
  orders: z.array(Item).min(1).max(2),
  slippageBps: z.number().int().min(10).max(5000).optional(),
  quoteAsset: z.enum(['SOL', 'USDC']).optional(),
  expiresInDays: z.number().int().min(1).max(90).optional(),
});

export const POST = route({ ratePerSec: 3, name: 'limit-create' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await assertFeatureOn('trading', b.mint);
  return json(await createLimitOrders(user.id, b.mint, b.orders as any, { slippageBps: b.slippageBps, quoteAsset: b.quoteAsset, expiresInDays: b.expiresInDays }), { status: 201 });
});

/** ?scope=open (default) or history; ?mint= limits to one token */
export const GET = route({ ratePerSec: 5, name: 'limit-list' }, async ({ req, user }) => {
  const u = new URL(req.url);
  const scope = u.searchParams.get('scope') === 'history' ? 'history' : 'open';
  return json({ items: await listLimitOrders(user.id, scope, u.searchParams.get('mint') ?? undefined) });
});
