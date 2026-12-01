/**
 * Clears recorded TEST trading data so the admin numbers start from zero. Users, wallets, PINs, withdrawals, deposits,
 * kill switches and fee settings are NOT touched.
 *
 *   npx tsx scripts/reset-trading-data.ts          shows what would be deleted (deletes nothing)
 *   npx tsx scripts/reset-trading-data.ts --yes    really deletes it (permanent, no undo)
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
const TABLES = ['orders', 'order_transitions', 'fills', 'positions', 'swaps', 'limit_orders', 'ledger_entries', 'quotes', 'idempotency_keys',
  'referral_commissions', 'balance_snapshots', 'feed_items', 'notifications', 'smart_buys', 'smart_alerts', 'perp_events', 'perp_risk_alerts'];

async function main() {
  const yes = process.argv.includes('--yes');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 40_000, ssl: process.env.DATABASE_URL?.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });
  const have = new Set((await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`)).rows.map((r) => r.tablename));
  const list = TABLES.filter((t) => have.has(t));
  console.log('\nRows that would be cleared:');
  for (const t of list) console.log(`  ${t.padEnd(22)} ${(await pool.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n}`);
  if (!yes) { console.log('\nNothing deleted. Run again with --yes to delete these rows for good.\n'); await pool.end(); return; }
  await pool.query(`TRUNCATE ${list.join(', ')} RESTART IDENTITY CASCADE`);
  console.log('\nDone. Trading data cleared. Users, wallets, withdrawals and settings are untouched.\n');
  await pool.end();
}
main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
