import Redis from 'ioredis';
import { env } from '@/lib/env';

/** Tiny cache/rate-limit interface. Falls back to in-memory when REDIS_URL is unset (dev only). */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  del(key: string): Promise<void>;
  incr(key: string, ttlSec: number): Promise<number>;
  lpushCap(key: string, value: string, cap: number): Promise<void>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
}

class MemoryKV implements KV {
  private m = new Map<string, { v: string; exp: number | null }>();
  private lists = new Map<string, string[]>();
  async get(k: string) {
    const e = this.m.get(k);
    if (!e) return null;
    if (e.exp && e.exp < Date.now()) { this.m.delete(k); return null; }
    return e.v;
  }
  async set(k: string, v: string, ttl?: number) { this.m.set(k, { v, exp: ttl ? Date.now() + ttl * 1000 : null }); }
  async del(k: string) { this.m.delete(k); }
  async incr(k: string, ttl: number) {
    const cur = Number((await this.get(k)) ?? 0) + 1;
    const e = this.m.get(k);
    this.m.set(k, { v: String(cur), exp: e?.exp ?? Date.now() + ttl * 1000 });
    return cur;
  }
  async lpushCap(k: string, v: string, cap: number) {
    const l = this.lists.get(k) ?? [];
    l.unshift(v);
    this.lists.set(k, l.slice(0, cap));
  }
  async lrange(k: string, s: number, e: number) { return (this.lists.get(k) ?? []).slice(s, e === -1 ? undefined : e + 1); }
}

class RedisKV implements KV {
  constructor(private r: Redis) {}
  get(k: string) { return this.r.get(k); }
  async set(k: string, v: string, ttl?: number) { if (ttl) await this.r.set(k, v, 'EX', ttl); else await this.r.set(k, v); }
  async del(k: string) { await this.r.del(k); }
  async incr(k: string, ttl: number) {
    const n = await this.r.incr(k);
    if (n === 1) await this.r.expire(k, ttl);
    return n;
  }
  async lpushCap(k: string, v: string, cap: number) { await this.r.lpush(k, v); await this.r.ltrim(k, 0, cap - 1); }
  lrange(k: string, s: number, e: number) { return this.r.lrange(k, s, e); }
}

/**
 * Redis can be slow or unreachable (a paused database, a bad network, a laptop on the other side of the world). Without a guard every request then waits
 * for the timeout, so the whole site crawls. This wrapper gives each call a short deadline; after a failure it switches to the in-memory copy for
 * 30 seconds (instant), then tries Redis again. Cached values and rate limits just restart empty during an outage, which is safe.
 */
class ResilientKV implements KV {
  private mem = new MemoryKV();
  private downUntil = 0;
  /** Values this process just read or wrote, kept for a few seconds. Cuts a Redis round trip from most cache reads. Never used for locks, nonces or counters. */
  private l1 = new Map<string, { v: string; exp: number }>();
  private static readonly SKIP = /^(stepup-nonce:|pin-ok:|rl:|perp:lock:)/;
  private remember(k: string, v: string, sec: number) {
    if (ResilientKV.SKIP.test(k)) return;
    if (this.l1.size > 3000) this.l1.clear();
    this.l1.set(k, { v, exp: Date.now() + sec * 1000 });
  }
  constructor(private redis: KV) {}
  private async run<T>(fn: (k: KV) => Promise<T>): Promise<T> {
    if (Date.now() < this.downUntil) return fn(this.mem);
    try {
      return await Promise.race([fn(this.redis), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('redis timeout')), 1_500))]);
    } catch (e: any) {
      this.downUntil = Date.now() + 30_000;
      console.error(`[redis] unavailable (${e?.message ?? e}); using in-memory for 30s`);
      return fn(this.mem);
    }
  }
  async get(k: string) {
    const h = this.l1.get(k);
    if (h && h.exp > Date.now()) return h.v;
    const v = await this.run((s) => s.get(k));
    if (v != null) this.remember(k, v, 3);
    return v;
  }
  async set(k: string, v: string, ttl?: number) {
    this.remember(k, v, Math.min(ttl ?? 30, 30));
    const write = this.run((s) => s.set(k, v, ttl));
    // cache writes are best-effort: do not make the caller wait a network round trip for them. Nonces must be durable, so those still wait.
    if (ResilientKV.SKIP.test(k)) await write; else void write.catch(() => undefined);
  }
  async del(k: string) { this.l1.delete(k); await this.run((s) => s.del(k)); }
  incr(k: string, ttl: number) { return this.run((s) => s.incr(k, ttl)); }
  lpushCap(k: string, v: string, cap: number) { return this.run((s) => s.lpushCap(k, v, cap)); }
  lrange(k: string, s: number, e: number) { return this.run((x) => x.lrange(k, s, e)); }
}

const g = globalThis as unknown as { __zyvaKV?: KV };
export function kv(): KV {
  if (!g.__zyvaKV) {
    g.__zyvaKV = env.redisUrl
      ? new ResilientKV(new RedisKV(new Redis(env.redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 3_000, commandTimeout: 1_500 }).on('error', () => undefined)))
      : new MemoryKV();
  }
  return g.__zyvaKV;
}
