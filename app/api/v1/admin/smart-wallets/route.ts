import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

const Add = z.object({ address: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Not a Solana address'), label: z.string().max(40).default('') });

export const GET = adminRoute('support', async () => json({ items: await query(`SELECT address, label, active, created_at FROM smart_wallets ORDER BY created_at DESC LIMIT 500`) }));

export const POST = adminRoute('admin', async ({ req, user }) => {
  const b = Add.parse(await req.json());
  await one(`INSERT INTO smart_wallets (address,label,added_by) VALUES ($1,$2,$3) ON CONFLICT (address) DO UPDATE SET label=$2, active=TRUE RETURNING address`, [b.address, b.label, user.id]);
  await audit(user.id, 'smart_wallet.add', 'smart_wallet', b.address, { label: b.label });
  return json({ ok: true });
});

export const DELETE = adminRoute('admin', async ({ req, user }) => {
  const address = new URL(req.url).searchParams.get('address');
  if (!address) throw new ZyvaError('VALIDATION_ERROR', 'address required', 422);
  await query(`UPDATE smart_wallets SET active=FALSE WHERE address=$1`, [address]);
  await audit(user.id, 'smart_wallet.remove', 'smart_wallet', address, {});
  return json({ ok: true });
});
