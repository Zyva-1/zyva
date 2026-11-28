import crypto from 'node:crypto';
import { one, query, tx } from '@/lib/db';
import { newRefreshToken, signJwt, hashToken } from '@/lib/auth/jwt';
import { identityFromUser, privy, type PrivyIdentity } from '@/lib/privy/server';
import { ZyvaError } from '@/types';
import { env } from '@/lib/env';
import { CHAINS } from '@/lib/wallet/assets';

type Q = { query: (sql: string, args?: unknown[]) => Promise<unknown> };
const SAVE_WALLET = `INSERT INTO wallets (user_id, chain_id, address, privy_wallet_id, type)
  VALUES ($1,$2,$3,$4,'embedded')
  ON CONFLICT (chain_id, address) DO UPDATE SET privy_wallet_id = COALESCE(EXCLUDED.privy_wallet_id, wallets.privy_wallet_id)`;

/** Extra-chain wallets are a bonus: if one cannot be saved (e.g. a chain row is missing because a migration has not run), log it and carry on, so sign-in itself never breaks. */
async function saveExtra(c: Q, userId: string, chainId: string, address: string, walletId: string | null) {
  await c.query('SAVEPOINT w');
  try { await c.query(SAVE_WALLET, [userId, chainId, address, walletId]); await c.query('RELEASE SAVEPOINT w'); }
  catch (e: any) { await c.query('ROLLBACK TO SAVEPOINT w'); console.warn(`[wallets] could not save ${chainId}: ${e?.message}. Run: npm run migrate`); }
}

/** Bitcoin, Tron, TON, Sui, Aptos and XRP addresses Privy created for this user. */
async function saveOtherWallets(c: Q, userId: string, id: PrivyIdentity) {
  for (const w of id.others) await saveExtra(c, userId, w.chainId, w.address, w.walletId);
}

/** Re-read the user's wallets from Privy and store any new ones (called after the app creates wallets on more chains). */
export async function syncWallets(userId: string) {
  const u = await one<{ privy_did: string }>('SELECT privy_did FROM users WHERE id=$1', [userId]);
  if (!u) return 0;
  const id = identityFromUser(u.privy_did, await privy().getUser(u.privy_did));
  return tx(async (c) => {
    await saveOtherWallets(c, userId, id);
    if (id.evmAddress) for (const [chainId, ch] of Object.entries(CHAINS)) if (ch.kind === 'evm') await saveExtra(c, userId, chainId, id.evmAddress, id.evmWalletId);
    return id.others.length + (id.evmAddress ? 1 : 0);
  });
}

export async function upsertUserFromIdentity(id: PrivyIdentity, refCode?: string) {
  if (!id.solanaAddress) {
    throw new ZyvaError('WALLET_PENDING', 'Wallet is still being created, retry in a moment', 409);
  }
  return tx(async (c) => {
    let u = (await c.query('SELECT * FROM users WHERE privy_did=$1', [id.did])).rows[0];
    if (!u) {
      const handle = `trader_${crypto.randomBytes(3).toString('hex')}`;
      const referrer = refCode ? (await c.query('SELECT id FROM users WHERE referral_code=$1', [refCode])).rows[0] : null;
      const isAdmin = !!id.email && env.adminEmails.includes(id.email.toLowerCase());
      u = (
        await c.query(
          `INSERT INTO users (privy_did, email, auth_provider, handle, referral_code, referred_by, role)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [id.did, id.email, id.provider, handle, crypto.randomBytes(4).toString('hex'), referrer?.id ?? null, isAdmin ? 'admin' : 'user'],
        )
      ).rows[0];
      if (referrer) {
        await c.query(`INSERT INTO notifications (user_id,kind,payload) VALUES ($1,'referral.joined',$2)`, [referrer.id, JSON.stringify({ handle })]);
      }
    } else if (id.email && env.adminEmails.includes(id.email.toLowerCase()) && u.role !== 'admin') {
      await c.query(`UPDATE users SET role='admin' WHERE id=$1`, [u.id]);
    }
    await c.query(
      `INSERT INTO wallets (user_id, chain_id, address, privy_wallet_id, type)
       VALUES ($1,'solana',$2,$3,'embedded')
       ON CONFLICT (chain_id, address) DO UPDATE SET privy_wallet_id = COALESCE(EXCLUDED.privy_wallet_id, wallets.privy_wallet_id)`,
      [u.id, id.solanaAddress, id.solanaWalletId],
    );
    // The same EVM address is the user's wallet on every EVM network, so store it once per network.
    if (id.evmAddress) {
      for (const [chainId, ch] of Object.entries(CHAINS)) {
        if (ch.kind !== 'evm') continue;
        await saveExtra(c, u.id, chainId, id.evmAddress, id.evmWalletId);
      }
    }
    await saveOtherWallets(c, u.id, id);
    return u as { id: string; handle: string; privacy_mode: string; privacy_set: boolean; status: string };
  });
}

export async function issueTokens(userId: string) {
  const access = signJwt(userId);
  const { token, hash } = newRefreshToken();
  await query(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '30 days')`, [userId, hash]);
  return { access, refresh: token };
}

export async function rotateRefresh(refresh: string) {
  const row = await one<{ id: string; user_id: string }>(
    `UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash=$1 AND revoked = FALSE AND expires_at > now() RETURNING id, user_id`,
    [hashToken(refresh)],
  );
  if (!row) throw new ZyvaError('UNAUTHENTICATED', 'Refresh token invalid or expired', 401);
  return issueTokens(row.user_id);
}

export async function revokeRefresh(refresh: string) {
  await query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash=$1', [hashToken(refresh)]);
}
