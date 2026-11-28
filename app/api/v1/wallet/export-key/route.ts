import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';
import { exportPhase, windowFor } from '@/lib/wallet/keyexport';
import { sendEmail } from '@/lib/notify/deliver';

const latest = (userId: string) => one<any>(`SELECT id, ready_at, expires_at FROM key_export_requests WHERE user_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 1`, [userId]);

/** Current request state (so the UI can show the countdown). */
export const GET = route({}, async ({ user }) => {
  const r = await latest(user.id);
  const phase = exportPhase(r);
  return json({ phase, id: phase === 'none' ? null : r.id, readyAt: phase === 'none' ? null : r.ready_at, expiresAt: phase === 'none' ? null : r.expires_at });
});

/** Start an export: needs a fresh step-up. Nothing is revealed now; a hold starts and the user is emailed. */
export const POST = route({ ratePerSec: 1, name: 'export-key' }, async ({ user }) => {
  if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);
  await query(`UPDATE key_export_requests SET status='cancelled' WHERE user_id=$1 AND status='pending' AND expires_at <= now()`, [user.id]);
  const existing = await latest(user.id);
  if (existing) return json({ phase: exportPhase(existing), id: existing.id, readyAt: existing.ready_at, expiresAt: existing.expires_at });
  const { readyAt, expiresAt } = windowFor();
  const row = await one<any>(`INSERT INTO key_export_requests (user_id, ready_at, expires_at) VALUES ($1,$2,$3) RETURNING id, ready_at, expires_at`, [user.id, readyAt, expiresAt]);
  const u = await one<{ email: string | null }>('SELECT email FROM users WHERE id=$1', [user.id]);
  if (u?.email) {
    await sendEmail(u.email, 'Zyva: private key export requested',
      `Someone requested to export your wallet's private key.\n\nIt becomes available at ${readyAt.toUTCString()} and stays open for 24 hours after that.\n\nIf this was NOT you, open Zyva > Settings > Security and cancel the request right away, then contact support.`).catch(() => false);
  }
  return json({ phase: 'waiting', id: row.id, readyAt: row.ready_at, expiresAt: row.expires_at }, { status: 201 });
});
