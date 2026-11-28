/**
 * Checks that Zyva is set up correctly. Prints OK / WARN / FAIL per item and never prints a secret.
 *
 *   npm run doctor
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

for (const f of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const E = process.env;
let fails = 0, warns = 0;
const ok = (m: string) => console.log(`  OK    ${m}`);
const warn = (m: string) => { warns++; console.log(`  WARN  ${m}`); };
const fail = (m: string) => { fails++; console.log(`  FAIL  ${m}`); };
const need = (k: string, why: string) => (E[k] ? ok(k) : fail(`${k} is missing: ${why}`));
const want = (k: string, why: string) => (E[k] ? ok(k) : warn(`${k} is empty: ${why}`));

async function main() {
  console.log('\nSettings');
  need('DATABASE_URL', 'the database'); need('JWT_SECRET', 'signs login sessions (use a long random string)');
  if (E.JWT_SECRET && E.JWT_SECRET.length < 32) fail('JWT_SECRET is too short (use at least 32 characters)');
  need('NEXT_PUBLIC_PRIVY_APP_ID', 'wallets and login'); need('PRIVY_APP_SECRET', 'wallets and login');
  need('PRIVY_AUTHORIZATION_PRIVATE_KEY', 'lets Zyva trade for users inside the policy');
  need('NEXT_PUBLIC_PRIVY_POLICY_ID', 'the trading policy'); need('NEXT_PUBLIC_PRIVY_SIGNER_ID', 'the trading signer');
  need('SOLANA_RPC_URL', 'Solana access (a Helius URL is best)'); need('ZYVA_FEE_ACCOUNT', 'where platform fees are sent');
  want('RESEND_API_KEY', 'emails (invites, alerts)'); want('VAPID_PRIVATE_KEY', 'phone/browser push alerts');
  want('ZYVA_ADMIN_EMAILS', 'who can open the admin area'); want('LIFI_INTEGRATOR', 'collecting the swap fee on Ethereum-style networks');
  if ((E.NEXT_PUBLIC_APP_URL ?? '').includes('localhost') && E.NODE_ENV === 'production') fail('NEXT_PUBLIC_APP_URL still points to localhost');

  if (E.ZYVA_FEE_ACCOUNT) {
    console.log('\nFee wallet');
    try {
      const { PublicKey } = await import('@solana/web3.js'); new PublicKey(E.ZYVA_FEE_ACCOUNT); ok('address is valid');
      const r = await fetch(E.SOLANA_RPC_URL!, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [E.ZYVA_FEE_ACCOUNT] }) }).then((x) => x.json()) as any;
      const sol = (r.result?.value ?? 0) / 1e9;
      sol >= 0.01 ? ok(`holds ${sol} SOL`) : warn('holds almost no SOL. Send it a little (0.01 SOL) so fee payments to it are accepted');
    } catch (e) { fail(`fee wallet check failed: ${(e as Error).message}`); }
  }

  if (E.SOLANA_RPC_URL) {
    console.log('\nSolana connection');
    try {
      const r = await fetch(E.SOLANA_RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }) }).then((x) => x.json()) as any;
      r.result === 'ok' ? ok('RPC answers') : fail(`RPC said ${JSON.stringify(r).slice(0, 100)}`);
      if (/api\.mainnet-beta\.solana\.com/.test(E.SOLANA_RPC_URL)) warn('using the free public RPC: it is rate limited and not suitable for live users. Use Helius.');
    } catch (e) { fail(`RPC not reachable: ${(e as Error).message}`); }
  }

  if (E.DATABASE_URL) {
    console.log('\nDatabase');
    const c = new pg.Client({ connectionString: E.DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(E.DATABASE_URL) ? undefined : { rejectUnauthorized: false } });
    try {
      await c.connect(); ok('connected');
      const done = new Set((await c.query('SELECT name FROM schema_migrations').catch(() => ({ rows: [] as any[] }))).rows.map((r: any) => r.name));
      const all = fs.readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort();
      const missing = all.filter((f) => !done.has(f));
      missing.length ? fail(`migrations not applied: ${missing.join(', ')}. Run: npm run migrate`) : ok(`all ${all.length} migrations applied`);
    } catch (e) { fail(`database error: ${(e as Error).message}`); } finally { await c.end().catch(() => undefined); }
  }

  if (E.REDIS_URL) {
    console.log('\nRedis');
    try {
      const { default: Redis } = await import('ioredis');
      const r = new Redis(E.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 5000, tls: E.REDIS_URL.startsWith('rediss') ? {} : undefined });
      await r.connect(); (await r.ping()) === 'PONG' ? ok('answers') : fail('no answer'); r.disconnect();
    } catch (e) { fail(`not reachable: ${(e as Error).message}`); }
  }

  console.log(`\n${fails ? 'NOT READY' : 'READY'}: ${fails} problem(s), ${warns} warning(s).\n`);
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
