/**
 * Measures how far your Zyva services are from this computer, so we can see exactly what makes pages slow.
 *   npm run perf
 * Prints timings only. Never prints a password or key.
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import Redis from 'ioredis';
import { effectiveDatabaseUrl } from '../lib/db';

for (const f of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const E = process.env;
const host = (u?: string) => { try { return new URL(u!).host.replace(/.*@/, '').replace(/^[^.]*-pooler\./, '*.'); } catch { return '(not set)'; } };
const ms = async (fn: () => Promise<unknown>) => { const t = performance.now(); try { await fn(); return Math.round(performance.now() - t); } catch (e: any) { return `ERR ${String(e?.message ?? e).slice(0, 50)}`; } };
const verdict = (v: number | string, good: number, bad: number) => typeof v === 'string' ? 'FAIL' : v <= good ? 'fast' : v <= bad ? 'OK' : 'SLOW';
const row = (name: string, where: string, v: number | string) => console.log(`${name.padEnd(26)} ${String(typeof v === 'number' ? v + ' ms' : v).padEnd(14)} ${verdict(v, 80, 250).padEnd(5)} ${where}`);

(async () => {
  console.log('Time for one round trip from this computer (lower is better). "SLOW" means over 250 ms.\n');
  if (E.DATABASE_URL) {
    const dbUrl = effectiveDatabaseUrl(E.DATABASE_URL); // what the website really uses
    const c = new pg.Client({ connectionString: dbUrl, connectionTimeoutMillis: 15000 });
    row('Database: connect', host(dbUrl), await ms(() => c.connect()));
    row('Database: 1st query', '', await ms(() => c.query('select 1')));
    const q: (number | string)[] = []; for (let i = 0; i < 5; i++) q.push(await ms(() => c.query('select 1')));
    row('Database: warm query', 'typical per query', q.filter((x) => typeof x === 'number').sort((a, b) => (a as number) - (b as number))[2] as number ?? 'ERR');
    await c.end().catch(() => undefined);
  }
  if (E.REDIS_URL) {
    const r = new Redis(E.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 10000, lazyConnect: true });
    row('Redis: connect', host(E.REDIS_URL), await ms(() => r.connect()));
    const q: (number | string)[] = []; for (let i = 0; i < 5; i++) q.push(await ms(() => r.ping()));
    row('Redis: ping', 'typical per call', q.filter((x) => typeof x === 'number').sort((a, b) => (a as number) - (b as number))[2] as number ?? 'ERR');
    r.disconnect();
  }
  const get = (u: string, init?: RequestInit) => async () => { const res = await fetch(u, { ...init, signal: AbortSignal.timeout(12000) }); await res.text(); };
  if (E.SOLANA_RPC_URL) row('Solana RPC', host(E.SOLANA_RPC_URL), await ms(get(E.SOLANA_RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"getLatestBlockhash"}' })));
  row('DexScreener', 'prices & charts', await ms(get('https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112')));
  row('GeckoTerminal', 'chart candles', await ms(get('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools')));
  row('Jupiter', 'quotes', await ms(get('https://lite-api.jup.ag/tokens/v2/search?query=SOL')));
  row('Privy', 'login', await ms(get('https://auth.privy.io/api/v1/apps/' + (E.NEXT_PUBLIC_PRIVY_APP_ID ?? 'x'), { headers: { 'privy-app-id': E.NEXT_PUBLIC_PRIVY_APP_ID ?? 'x' } })));
  if (/neon\.tech/.test(E.DATABASE_URL ?? '') && !/-pooler/.test(E.DATABASE_URL ?? '')) console.log('\nTip: your Neon address is the direct one. In the Neon dashboard, copy the "Pooled connection" string (host contains -pooler) into DATABASE_URL: faster connects, fewer dropped connections.');
  console.log('\nHow to read it: every page runs several of these one after another. A database or Redis over ~150 ms is the usual cause of slow clicks.');
  console.log('Fix: create the database and Redis in the region closest to you (or to where your users are), and host the app in that same region.');
})();
