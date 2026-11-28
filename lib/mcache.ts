/**
 * Tiny in-process cache with request sharing. With the database and Redis in another region every trip costs 100-400 ms,
 * so hot, rarely-changing reads (prices for 2 s, kill switches for 3 s, token rows for 5 s) are answered from memory.
 * The same lookup asked for twice at once shares one trip. Only successful results are kept.
 */
const store = new Map<string, { at: number; v: unknown }>();
const flying = new Map<string, Promise<unknown>>();

/**
 * staleMs: after the value is `ttlMs` old, keep ANSWERING with it instantly for up to `staleMs` more while a fresh copy is fetched in the background
 * ("stale while revalidate"). Nobody waits on a slow outside service (DexScreener, Jupiter, GeckoTerminal) except the very first request.
 */
export function memo<T>(key: string, ttlMs: number, load: () => Promise<T>, staleMs = 0): Promise<T> {
  const hit = store.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttlMs) return Promise.resolve(hit.v as T);
  const f = flying.get(key);
  if (hit && age < ttlMs + staleMs) {
    if (!f) { const p = refresh(key, load); p.catch(() => undefined); }   // refresh quietly; keep serving the old value
    return Promise.resolve(hit.v as T);
  }
  if (f) return f as Promise<T>;
  return refresh(key, load);
}
function refresh<T>(key: string, load: () => Promise<T>): Promise<T> {
  const p = load().then((v) => {
    store.set(key, { at: Date.now(), v });
    if (store.size > 3000) { const cut = Date.now() - 600_000; for (const [k, e] of store) if (e.at < cut) store.delete(k); if (store.size > 3000) store.clear(); }
    return v;
  }).finally(() => flying.delete(key));
  flying.set(key, p);
  return p;
}
/** What is in memory right now, however old. Never waits and never fetches. */
export const peek = <T>(key: string): T | undefined => store.get(key)?.v as T | undefined;
export const forget = (key: string) => { store.delete(key); };
