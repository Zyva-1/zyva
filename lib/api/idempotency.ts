import crypto from 'node:crypto';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

/**
 * Every state-changing endpoint is idempotent. Key stored 24h.
 * Same key + same body -> replay stored response. Same key + different body -> 422.
 * The first caller reserves the key (INSERT ... ON CONFLICT DO NOTHING); concurrent duplicates get 409.
 */
let lastSweep = 0;
export async function withIdempotency<T>(
  userId: string,
  key: string | null,
  routeName: string,
  body: unknown,
  run: () => Promise<{ status: number; data: T }>,
): Promise<{ status: number; data: T; replayed: boolean }> {
  if (!key) throw new ZyvaError('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required', 400);
  const hash = crypto.createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');

  // housekeeping at most every 10 minutes per process (it used to cost a database round trip on every single trade)
  if (Date.now() - lastSweep > 600_000) { lastSweep = Date.now(); void query("DELETE FROM idempotency_keys WHERE created_at < now() - interval '24 hours'").catch(() => undefined); }
  const inserted = await query(
    `INSERT INTO idempotency_keys (user_id, key, route, request_hash) VALUES ($1,$2,$3,$4)
     ON CONFLICT DO NOTHING RETURNING key`,
    [userId, key, routeName, hash],
  );
  if (inserted.length === 0) {
    const existing = await one<{ request_hash: string; response: T | null; status: number | null }>(
      'SELECT request_hash, response, status FROM idempotency_keys WHERE user_id=$1 AND key=$2 AND route=$3',
      [userId, key, routeName],
    );
    if (!existing) throw new ZyvaError('IDEMPOTENCY_CONFLICT', 'Retry shortly', 409);
    if (existing.request_hash !== hash) {
      throw new ZyvaError('IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was used with a different request', 422);
    }
    if (existing.response === null || existing.status === null) {
      throw new ZyvaError('REQUEST_IN_PROGRESS', 'The original request is still in progress', 409);
    }
    return { status: existing.status, data: existing.response, replayed: true };
  }

  try {
    const out = await run();
    // saved in the background: the user does not wait a database round trip just so a retry can be replayed
    void query('UPDATE idempotency_keys SET response=$4, status=$5 WHERE user_id=$1 AND key=$2 AND route=$3', [
      userId, key, routeName, JSON.stringify(out.data, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), out.status,
    ]).catch(() => undefined);
    return { ...out, replayed: false };
  } catch (e) {
    // free the key so the client can retry after a hard failure that had no side effects
    if (e instanceof ZyvaError) {
      await query('UPDATE idempotency_keys SET response=$4, status=$5 WHERE user_id=$1 AND key=$2 AND route=$3', [
        userId, key, routeName, JSON.stringify({ code: e.code, detail: e.message }), e.status,
      ]);
    }
    throw e;
  }
}
