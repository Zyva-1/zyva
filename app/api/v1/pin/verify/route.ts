import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { openPinWindow, verifyPin } from '@/lib/auth/pin';

/** Check the PIN. A correct one opens a short window for the wallet step-up that follows. Wrong tries are counted and lock the PIN. */
export const POST = route({ ratePerSec: 2, name: 'pin-verify' }, async ({ req, user }) => {
  const { pin } = z.object({ pin: z.string().regex(/^\d{4}$/, 'Enter your 4-digit PIN') }).parse(await req.json());
  await verifyPin(user.id, pin);
  await openPinWindow(user.id);
  return json({ ok: true });
});
