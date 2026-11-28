import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

export const GET = route({}, async ({ user }) => {
  const u = await one(
    `SELECT u.id, u.handle, u.email, u.bio, u.privacy_mode, u.privacy_set, u.trade_delay_s, u.role, u.referral_code,
            w.address AS wallet_address,
            EXISTS (SELECT 1 FROM user_pins p WHERE p.user_id = u.id) AS pin_set
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id AND w.chain_id='solana' AND w.type='embedded'
      WHERE u.id=$1`,
    [user.id],
  );
  return json({ user: u });
});

const Patch = z.object({
  handle: z.string().regex(/^[a-z0-9_]{3,20}$/).optional(),
  bio: z.string().max(160).optional(),
  privacyMode: z.enum(['public', 'followers', 'private']).optional(),
  tradeDelaySec: z.number().int().min(0).max(3600).optional(),
});

export const PATCH = route({}, async ({ req, user }) => {
  const b = Patch.parse(await req.json());
  try {
    await query(
      `UPDATE users SET
         handle = COALESCE($2, handle),
         bio = COALESCE($3, bio),
         privacy_mode = COALESCE($4, privacy_mode),
         privacy_set = privacy_set OR ($4::text IS NOT NULL),
         trade_delay_s = COALESCE($5, trade_delay_s)
       WHERE id=$1`,
      [user.id, b.handle ?? null, b.bio ?? null, b.privacyMode ?? null, b.tradeDelaySec ?? null],
    );
  } catch (e: any) {
    if (e.code === '23505') throw new ZyvaError('HANDLE_TAKEN', 'That handle is taken', 409);
    throw e;
  }
  return json({ ok: true });
});
