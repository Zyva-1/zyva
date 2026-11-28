import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { resetPin } from '@/lib/auth/pin';
import { checkChallengeSignature } from '@/lib/auth/stepup-signature';

/** Forgot PIN: prove control of the wallet (Privy asks the user to confirm, and for MFA/passkey if enrolled), then choose a new PIN. */
export const POST = route({ ratePerSec: 1, name: 'pin-reset' }, async ({ req, user }) => {
  const b = z.object({ nonce: z.string().length(32), signature: z.string().min(80).max(100), pin: z.string().regex(/^\d{4}$/, 'The PIN must be exactly 4 digits') }).parse(await req.json());
  await checkChallengeSignature(user.id, b.nonce, b.signature);
  await resetPin(user.id, b.pin);
  return json({ ok: true });
});
