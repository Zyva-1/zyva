import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { EVM_TRADE_CHAINS } from '@/lib/market-data/dexscreener';

/** Which extra networks users can buy coins on. Off by default. */
export const GET = adminRoute('support', async () => {
  const rows = await query(`SELECT id, name, enabled_spot AS enabled FROM chains WHERE id = ANY($1) ORDER BY name`, [[...EVM_TRADE_CHAINS]]);
  return json({ items: rows });
});

const Body = z.object({ id: z.enum(EVM_TRADE_CHAINS), enabled: z.boolean() });

export const PUT = adminRoute('admin', async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await query(`UPDATE chains SET enabled_spot = $2 WHERE id = $1`, [b.id, b.enabled]);
  await audit(user.id, b.enabled ? 'chain.trading.on' : 'chain.trading.off', 'chain', b.id, {});
  return json({ ok: true });
});
