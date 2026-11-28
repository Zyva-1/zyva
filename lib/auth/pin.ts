import crypto from 'node:crypto';
import { one, query, tx } from '@/lib/db';
import { env } from '@/lib/env';
import { notify } from '@/lib/notify';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';

/**
 * Transaction PIN. A 4-digit code the user chooses during onboarding and types before any step-up check (withdrawals, key export, bridge sends).
 * 4 digits is only 10,000 possibilities, so the safety comes from the rules around it:
 *  - it is checked on our server only, never in the browser;
 *  - 5 wrong tries lock it for 30 minutes (and the user is told);
 *  - only a salted + peppered scrypt hash is stored, so a copy of the database cannot be used to guess PINs offline.
 */
export const MAX_TRIES = 5;
export const LOCK_MIN = 30;
const PIN_OK_SEC = 120;   // after a correct PIN the next step has this long to finish

export function pinProblem(pin: unknown): string | null {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return 'The PIN must be exactly 4 digits';
  if (/^(\d)\1{3}$/.test(pin)) return 'That PIN is too easy to guess. Avoid repeating digits.';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'That PIN is too easy to guess. Avoid simple sequences like 1234.';
  return null;
}

const hashPin = (pin: string, salt: string) => crypto.scryptSync(pin, `${salt}:${env.pinPepper}`, 32).toString('hex');
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

export async function pinStatus(userId: string): Promise<{ set: boolean; lockedUntil: string | null }> {
  const r = await one<{ locked_until: Date | null }>('SELECT locked_until FROM user_pins WHERE user_id=$1', [userId]);
  const lockedUntil = r?.locked_until && new Date(r.locked_until).getTime() > Date.now() ? new Date(r.locked_until).toISOString() : null;
  return { set: !!r, lockedUntil };
}

export async function setPin(userId: string, pin: string): Promise<void> {
  const bad = pinProblem(pin); if (bad) throw new ZyvaError('PIN_INVALID', bad, 422);
  const salt = crypto.randomBytes(16).toString('hex');
  const r = await query('INSERT INTO user_pins (user_id, hash, salt) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id', [userId, hashPin(pin, salt), salt]);
  if (!r.length) throw new ZyvaError('PIN_EXISTS', 'You already have a PIN. Use Change PIN in Settings.', 409);
}

/** Checks the PIN and counts the miss. Locks after MAX_TRIES wrong guesses in a row. */
export async function verifyPin(userId: string, pin: string): Promise<void> {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new ZyvaError('PIN_WRONG', 'Enter your 4-digit PIN', 401);
  const out = await tx(async (c) => {
    const row = (await c.query('SELECT hash, salt, failed, locked_until FROM user_pins WHERE user_id=$1 FOR UPDATE', [userId])).rows[0];
    if (!row) return { kind: 'none' as const };
    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now())
      return { kind: 'locked' as const, mins: Math.max(1, Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60000)) };
    if (same(hashPin(pin, row.salt), row.hash)) {
      await c.query('UPDATE user_pins SET failed=0, locked_until=NULL WHERE user_id=$1', [userId]);
      return { kind: 'ok' as const };
    }
    const failed = row.failed + 1;
    if (failed >= MAX_TRIES) {
      await c.query(`UPDATE user_pins SET failed=0, locked_until=now() + make_interval(mins => $2) WHERE user_id=$1`, [userId, LOCK_MIN]);
      await notify(c, userId, 'announcement', { message: `Someone entered the wrong transaction PIN ${MAX_TRIES} times. PIN entry is paused for ${LOCK_MIN} minutes. If this wasn't you, change your PIN in Settings.` });
      return { kind: 'locked' as const, mins: LOCK_MIN };
    }
    await c.query('UPDATE user_pins SET failed=$2 WHERE user_id=$1', [userId, failed]);
    return { kind: 'wrong' as const, left: MAX_TRIES - failed };
  });
  if (out.kind === 'none') throw new ZyvaError('PIN_NOT_SET', 'Create your transaction PIN first', 428);
  if (out.kind === 'locked') throw new ZyvaError('PIN_LOCKED', `Too many wrong tries. Try again in ${out.mins} minute${out.mins === 1 ? '' : 's'}.`, 429);
  if (out.kind === 'wrong') throw new ZyvaError('PIN_WRONG', `Wrong PIN. ${out.left} ${out.left === 1 ? 'try' : 'tries'} left.`, 401);
}

/** A correct PIN opens a short window, which the step-up check then uses up. */
export async function openPinWindow(userId: string) { await kv().set(`pin-ok:${userId}`, '1', PIN_OK_SEC); }
export async function pinWindowOpen(userId: string): Promise<boolean> { return !!(await kv().get(`pin-ok:${userId}`)); }
export async function closePinWindow(userId: string) { await kv().del(`pin-ok:${userId}`); }

export async function changePin(userId: string, current: string, next: string): Promise<void> {
  const bad = pinProblem(next); if (bad) throw new ZyvaError('PIN_INVALID', bad, 422);
  await verifyPin(userId, current);
  const salt = crypto.randomBytes(16).toString('hex');
  await query('UPDATE user_pins SET hash=$2, salt=$3, failed=0, locked_until=NULL, updated_at=now() WHERE user_id=$1', [userId, hashPin(next, salt), salt]);
  await notify(null, userId, 'announcement', { message: 'Your transaction PIN was changed. If this wasn’t you, contact support right away.' });
}

/** Forgot-PIN: the caller must already have proved control of the wallet (signature). Sets a new PIN and tells the user. */
export async function resetPin(userId: string, next: string): Promise<void> {
  const bad = pinProblem(next); if (bad) throw new ZyvaError('PIN_INVALID', bad, 422);
  const salt = crypto.randomBytes(16).toString('hex');
  await query(
    `INSERT INTO user_pins (user_id, hash, salt) VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET hash=$2, salt=$3, failed=0, locked_until=NULL, updated_at=now()`, [userId, hashPin(next, salt), salt]);
  await notify(null, userId, 'announcement', { message: 'Your transaction PIN was reset. If this wasn’t you, contact support right away.' });
}
