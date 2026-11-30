import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { env } from '@/lib/env';

const g = globalThis as unknown as { __zyvaPool?: Pool };

/**
 * Neon has a direct address and a pooled one (same name with "-pooler" after the endpoint id). The pooled one connects much faster and
 * survives many short requests, so the website uses it automatically. The worker keeps the direct address because it LISTENs for notifications,
 * which a pooled connection cannot do. Set DATABASE_URL_DIRECT=1 to turn this off.
 */
export function effectiveDatabaseUrl(url: string, isWorker = process.env.ZYVA_PROCESS === 'worker'): string {
  if (isWorker || process.env.DATABASE_URL_DIRECT === '1') return url;
  return url.replace(/(@ep-[a-z0-9-]+?)(?<!-pooler)(\.[a-z0-9.-]+\.neon\.tech)/i, '$1-pooler$2');
}

export function pool(): Pool {
  if (!g.__zyvaPool) {
    g.__zyvaPool = new Pool({ connectionString: effectiveDatabaseUrl(env.databaseUrl), max: 20, keepAlive: true, keepAliveInitialDelayMillis: 10_000, idleTimeoutMillis: 600_000, connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS) || 10_000 });
  }
  return g.__zyvaPool;
}

export async function query<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool().query<T>(text, params as any[]);
  return r.rows;
}

export async function one<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
