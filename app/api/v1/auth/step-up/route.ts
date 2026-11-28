import crypto from 'node:crypto';
import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { kv } from '@/lib/redis';
import { pinStatus, pinWindowOpen, closePinWindow } from '@/lib/auth/pin';
import { checkChallengeSignature, stepUpMessage } from '@/lib/auth/stepup-signature';
import { ZyvaError } from '@/types';

/**
 * Step-up auth (withdrawals, key export): two things must both be true before the 5-minute window opens:
 *  1. the user typed their transaction PIN (POST /pin/verify), and
 *  2. the user proves control of their embedded wallet by signing a one-time challenge. Privy enforces the user's own
 *     confirmation (and MFA/passkey if enrolled) at signing time, and we verify the ed25519 signature server-side.
 */
export const GET = route({}, async ({ user }) => {
  const nonce = crypto.randomBytes(16).toString('hex');
  await kv().set(`stepup-nonce:${user.id}`, nonce, 120);
  return json({ nonce, message: stepUpMessage(nonce) });
});

const Body = z.object({ nonce: z.string().length(32), signature: z.string().min(80).max(100) });

export const POST = route({ ratePerSec: 3, name: 'step-up' }, async ({ req, user }) => {
  const { nonce, signature } = Body.parse(await req.json());
  if (!(await pinStatus(user.id)).set) throw new ZyvaError('PIN_NOT_SET', 'Create your transaction PIN first', 428);
  if (!(await pinWindowOpen(user.id))) throw new ZyvaError('PIN_REQUIRED', 'Enter your PIN to continue', 401);
  await checkChallengeSignature(user.id, nonce, signature);
  await closePinWindow(user.id);                      // each PIN entry opens exactly one step-up
  await kv().set(`stepup:${user.id}`, '1', 300);
  return json({ ok: true, validForSec: 300 });
});
