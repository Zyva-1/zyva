import { ZyvaError } from '@/types';

/**
 * Stops the same money action from running twice by accident (double tap, two open tabs, a retry after a slow connection).
 * An identical request from the same user is refused while the first is still running and for a few seconds after it starts.
 * Kept in this process, which is enough for an accidental repeat; it never blocks a different order.
 */
const recent = new Map<string, number>();
const WINDOW_MS = 4000;

export async function once<T>(userId: string, action: string, body: unknown, run: () => Promise<T>): Promise<T> {
  const key = `${userId}:${action}:${JSON.stringify(body)}`;
  const now = Date.now();
  const seen = recent.get(key);
  if (seen && now - seen < WINDOW_MS) throw new ZyvaError('DUPLICATE_REQUEST', 'That request was just sent. Check your positions before trying again.', 409);
  if (recent.size > 2000) for (const [k, t] of recent) if (now - t > WINDOW_MS) recent.delete(k);
  recent.set(key, now);
  try { return await run(); }
  catch (e) { recent.delete(key); throw e; }   // a failed attempt can be retried straight away
}
