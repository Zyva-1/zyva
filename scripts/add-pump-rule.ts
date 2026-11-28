/**
 * Adds the Pump.fun program to the Zyva signing policy in Privy.
 *
 *   npx tsx scripts/add-pump-rule.ts
 *
 * Why a script: the policy is owned by Zyva's authorization key, so the Privy dashboard cannot edit it ("requires authorization
 * from signers external to the Privy Dashboard"). This signs the change with that key, read from .env.local on this computer.
 * It prints no secrets. Safe to run twice: it does nothing if the rule is already there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PrivyClient } from '@privy-io/server-auth';

for (const f of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
const secret = process.env.PRIVY_APP_SECRET;
const authKey = process.env.PRIVY_AUTHORIZATION_PRIVATE_KEY;
const policyId = process.env.NEXT_PUBLIC_PRIVY_POLICY_ID;
const missing = [['NEXT_PUBLIC_PRIVY_APP_ID', appId], ['PRIVY_APP_SECRET', secret], ['PRIVY_AUTHORIZATION_PRIVATE_KEY', authKey], ['NEXT_PUBLIC_PRIVY_POLICY_ID', policyId]].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error(`Missing in .env.local: ${missing.join(', ')}`); process.exit(1); }

async function main() {
  const privy = new PrivyClient(appId!, secret!, { walletApi: { authorizationPrivateKey: authKey! } });
  const policy: any = await privy.walletApi.getPolicy({ id: policyId! });
  console.log(`Policy "${policy.name}" has ${policy.rules?.length ?? 0} rules.`);
  const has = (policy.rules ?? []).some((r: any) => JSON.stringify(r.conditions ?? []).includes(PUMP));
  if (has) { console.log('The Pump.fun rule is already there. Nothing to do.'); return; }
  await privy.walletApi.addRuleToPolicy({
    policyId: policyId!, name: 'Allow Pump.fun', action: 'ALLOW', method: 'signTransaction',
    // the SDK passes conditions straight through, and Privy's API wants snake_case keys here
    conditions: [{ field_source: 'solana_program_instruction', field: 'programId', operator: 'eq', value: PUMP }] as any,
  });
  const after: any = await privy.walletApi.getPolicy({ id: policyId! });
  console.log(`Done. The policy now has ${after.rules?.length ?? '?'} rules, including "Allow Pump.fun".`);
}
main().catch((e) => { console.error('Failed:', e?.message ?? e); process.exit(1); });
