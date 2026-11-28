/**
 * Tells Helius which wallets to watch (the active ones in the admin "Smart wallets" tab) and where to send their swaps.
 * Run after adding or removing wallets:   npm run sync-smart
 * Needs in .env.local: HELIUS_API_KEY, HELIUS_WEBHOOK_SECRET, APP_URL (your public https address, e.g. https://zyva.app).
 * The first run creates the webhook and prints its id; put it in .env.local as HELIUS_WEBHOOK_ID so later runs update it.
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

for (const f of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

(async () => {
  const { HELIUS_API_KEY: key, HELIUS_WEBHOOK_SECRET: secret, APP_URL: app, HELIUS_WEBHOOK_ID: id, DATABASE_URL: db } = process.env;
  if (!key || !secret || !app || !db) { console.error('Missing one of HELIUS_API_KEY, HELIUS_WEBHOOK_SECRET, APP_URL, DATABASE_URL in .env.local'); process.exit(1); }
  if (!/^https:\/\//.test(app)) { console.error('APP_URL must be a public https address (Helius cannot reach localhost).'); process.exit(1); }
  const client = new pg.Client({ connectionString: db }); await client.connect();
  const addresses = (await client.query(`SELECT address FROM smart_wallets WHERE active`)).rows.map((r) => r.address);
  await client.end();
  if (!addresses.length) { console.error('No active smart wallets yet. Add some in Admin → Smart wallets first.'); process.exit(1); }
  const body = { webhookURL: `${app.replace(/\/$/, '')}/api/v1/webhooks/helius`, transactionTypes: ['SWAP'], accountAddresses: addresses, webhookType: 'enhanced', authHeader: secret };
  const r = await fetch(`https://api.helius.xyz/v0/webhooks${id ? `/${id}` : ''}?api-key=${key}`, { method: id ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('Helius refused:', r.status, JSON.stringify(j).slice(0, 300)); process.exit(1); }
  console.log(`Watching ${addresses.length} wallet(s).`);
  if (!id && j.webhookID) console.log(`Webhook created. Add this line to .env.local:  HELIUS_WEBHOOK_ID=${j.webhookID}`);
})();
