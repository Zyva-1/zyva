// Read-only health check: shows what has been failing for real users. Changes nothing, prints no emails or wallet addresses.
import pg from 'pg';
import fs from 'node:fs';
for (const f of ['.env.local', '.env']) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const show = async (title, sql) => { console.log(`\n== ${title}`); try { const r = await c.query(sql); console.table(r.rows); if (!r.rows.length) console.log('(none)'); } catch (e) { console.log('error:', e.message); } };
await show('Orders, last 48 hours, by status', `SELECT status, side, count(*) FROM orders WHERE created_at > now() - interval '48 hours' GROUP BY 1,2 ORDER BY 3 DESC`);
await show('Why orders failed (last 48 hours)', `SELECT error_code, left(error_detail, 110) AS detail, count(*) FROM orders WHERE created_at > now() - interval '48 hours' AND error_code IS NOT NULL GROUP BY 1,2 ORDER BY 3 DESC LIMIT 15`);
await show('Orders stuck "submitted" for more than 2 minutes', `SELECT id, side, created_at, now() - created_at AS age FROM orders WHERE status = 'submitted' AND created_at < now() - interval '2 minutes' ORDER BY created_at DESC LIMIT 10`);
await show('Withdrawals, last 7 days, by status', `SELECT status, chain_id, count(*) FROM withdrawals WHERE created_at > now() - interval '7 days' GROUP BY 1,2 ORDER BY 3 DESC`);
await show('Latest 10 withdrawals', `SELECT created_at, chain_id, asset, status, (tx_hash IS NOT NULL) AS has_tx, release_at FROM withdrawals ORDER BY created_at DESC LIMIT 10`);
await show('Swaps (other chains), last 7 days', `SELECT status, from_chain, count(*) FROM swaps WHERE created_at > now() - interval '7 days' GROUP BY 1,2`);
await show('Newest users', `SELECT count(*) AS users, max(created_at) AS latest_signup FROM users`);
await c.end();
