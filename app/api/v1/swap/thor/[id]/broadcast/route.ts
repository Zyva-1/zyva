import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { kv } from '@/lib/redis';
import { assertFeatureOn } from '@/lib/killswitch';
import { submitSigned } from '@/lib/chains/send';
import { explorerFor } from '@/lib/chains/explorers';
import { ZyvaError } from '@/types';

const Body = z.object({ signatures: z.array(z.string().min(20).max(400)).min(1).max(100) });

/** The wallet signed the payment to the swap vault; we check it is still fresh and then send exactly the payment we built. */
export const POST = route<{ id: string }>({ ratePerSec: 2, name: 'thor-broadcast' }, async ({ req, user, params }) => {
  const { signatures } = Body.parse(await req.json());
  await assertFeatureOn('trading');
  if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);
  const s = await one<any>(`SELECT * FROM swaps WHERE id=$1 AND user_id=$2 AND engine='thorchain'`, [params.id, user.id]);
  if (!s) throw new ZyvaError('NOT_FOUND', 'Swap not found', 404);
  if (s.status !== 'pending' || !s.plan) throw new ZyvaError('INVALID_STATE', 'This swap is not waiting for a signature', 409);
  if (s.expires_at && new Date(s.expires_at).getTime() < Date.now()) throw new ZyvaError('QUOTE_EXPIRED', 'This quote expired. Get a new one.', 409);
  const claimed = await one(`UPDATE swaps SET status='submitted' WHERE id=$1 AND status='pending' RETURNING id`, [s.id]);
  if (!claimed) throw new ZyvaError('INVALID_STATE', 'Already submitted', 409);
  try {
    const hash = await submitSigned(s.from_chain, s.plan, signatures, s.plan.publicKey);
    await one(`UPDATE swaps SET tx_hash=$2 WHERE id=$1 RETURNING id`, [s.id, hash]);
    return json({ id: s.id, status: 'submitted', txHash: hash, explorer: explorerFor(s.from_chain, hash) });
  } catch (e) {
    await one(`UPDATE swaps SET status='pending' WHERE id=$1 AND tx_hash IS NULL RETURNING id`, [s.id]); // nothing was sent: they can retry until it expires
    throw e;
  }
});
