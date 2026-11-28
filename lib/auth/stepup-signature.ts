import crypto from 'node:crypto';
import bs58 from 'bs58';
import { one } from '@/lib/db';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';

/** The user proves control of their own embedded wallet by signing a one-time challenge (see /api/v1/auth/step-up). */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
export const stepUpMessage = (nonce: string) => `Zyva security check\nConfirm it's you to continue.\nNonce: ${nonce}`;

export async function checkChallengeSignature(userId: string, nonce: string, signature: string): Promise<void> {
  const stored = await kv().get(`stepup-nonce:${userId}`);
  if (!stored || stored !== nonce) throw new ZyvaError('STEP_UP_STALE', 'Challenge expired, try again', 401);
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [userId]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
  const pub = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(bs58.decode(w.address))]), format: 'der', type: 'spki' });
  const ok = crypto.verify(null, Buffer.from(stepUpMessage(nonce)), pub, Buffer.from(signature, 'base64'));
  if (!ok) throw new ZyvaError('STEP_UP_FAILED', 'Signature check failed', 401);
  await kv().del(`stepup-nonce:${userId}`); // single use
}
