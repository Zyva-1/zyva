import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { changePin, pinStatus, setPin } from '@/lib/auth/pin';

/** GET: is a PIN set / locked. POST {pin}: create it (once, during onboarding). PUT {current,next}: change it. */
export const GET = route({}, async ({ user }) => json(await pinStatus(user.id)));

const Pin = z.string().regex(/^\d{4}$/, 'The PIN must be exactly 4 digits');
export const POST = route({ ratePerSec: 2, name: 'pin-set' }, async ({ req, user }) => {
  const { pin } = z.object({ pin: Pin }).parse(await req.json());
  await setPin(user.id, pin);
  return json({ ok: true });
});
export const PUT = route({ ratePerSec: 2, name: 'pin-change' }, async ({ req, user }) => {
  const b = z.object({ current: Pin, next: Pin }).parse(await req.json());
  await changePin(user.id, b.current, b.next);
  return json({ ok: true });
});
