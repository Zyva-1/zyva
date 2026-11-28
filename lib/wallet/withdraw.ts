import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { connection } from '@/lib/solana/connection';
import { DEPOSIT_ASSETS } from '@/lib/solana/constants';
import { isValidSolanaAddress } from '@/lib/solana/guard';
import { ZyvaError } from '@/types';

export type WithdrawAsset = keyof typeof DEPOSIT_ASSETS;
/** First send to a new address waits this long. Default 24h; WITHDRAWAL_HOLD_HOURS can SHORTEN it for testing (0 to 24). Never longer than 24h, never negative. */
const hours = Number(process.env.WITHDRAWAL_HOLD_HOURS ?? 24);
export const HOLD_MS = (Number.isFinite(hours) ? Math.min(24, Math.max(0, hours)) : 24) * 3600 * 1000;

/** Plain-words length of the hold, for messages shown to users (the hold is set with WITHDRAWAL_HOLD_HOURS). */
export const holdLabel = () => { const h = Math.round(HOLD_MS / 3600000); return `${h} hour${h === 1 ? '' : 's'}`; };

export function dailyLimitUsd(): number {
  return Number(process.env.WITHDRAW_DAILY_LIMIT_USD ?? 5000);
}

/** Address format validation + block contracts/programs (funds sent to executable accounts are usually lost). */
export async function validateDestination(to: string, from: string): Promise<PublicKey> {
  if (!isValidSolanaAddress(to)) throw new ZyvaError('INVALID_ADDRESS', 'That is not a valid Solana address', 422);
  if (to === from) throw new ZyvaError('INVALID_ADDRESS', 'Cannot withdraw to your own Zyva wallet', 422);
  const info = await connection().getAccountInfo(new PublicKey(to)).catch(() => null);
  if (info?.executable) throw new ZyvaError('CONTRACT_ADDRESS', 'Destination is a program address, not a wallet', 422);
  return new PublicKey(to);
}

/** Next-hold decision for a first withdrawal to a new address. */
export function holdFor(isKnownAddress: boolean, now = new Date()): { held: boolean; releaseAt: Date | null } {
  if (isKnownAddress) return { held: false, releaseAt: null };
  if (HOLD_MS === 0) return { held: false, releaseAt: null };
  return { held: true, releaseAt: new Date(now.getTime() + HOLD_MS) };
}

export function withinDailyLimit(usedUsd: number, thisUsd: number, limit = dailyLimitUsd()): boolean {
  return usedUsd + thisUsd <= limit;
}

/** Unsigned transfer for the CLIENT to sign with its own Privy wallet (withdrawals are outside the session-signer policy). */
export async function buildWithdrawalTx(asset: string, from: string, to: string, amount: bigint, token?: { mint: string; decimals: number }) {
  const conn = connection();
  const payer = new PublicKey(from);
  const dest = new PublicKey(to);
  const ixs = [];
  if (asset === 'SOL') {
    ixs.push(SystemProgram.transfer({ fromPubkey: payer, toPubkey: dest, lamports: amount }));
  } else {
    const a = token ?? DEPOSIT_ASSETS[asset as WithdrawAsset];
    const mint = new PublicKey(a.mint);
    const src = getAssociatedTokenAddressSync(mint, payer, true);
    const dst = getAssociatedTokenAddressSync(mint, dest, true);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(payer, dst, dest, mint));
    ixs.push(createTransferCheckedInstruction(src, mint, dst, payer, amount, a.decimals));
  }
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  return {
    tx,
    unsignedB64: Buffer.from(tx.serialize()).toString('base64'),
    messageB64: Buffer.from(msg.serialize()).toString('base64'),
    blockhash,
    lastValidBlockHeight,
  };
}

export const isMintAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

/** Any classic SPL token the wallet holds can be sent. Checks the address really is a token mint and reads its decimals from chain, never from the client. */
export async function mintDecimals(mint: string): Promise<number> {
  if (!isMintAddress(mint)) throw new ZyvaError('UNSUPPORTED_ASSET', 'Unknown coin', 422);
  const info = await connection().getParsedAccountInfo(new PublicKey(mint)).catch(() => null);
  const v: any = info?.value;
  if (!v || v.owner?.toBase58?.() !== 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || v.data?.parsed?.type !== 'mint') throw new ZyvaError('UNSUPPORTED_ASSET', 'That is not a supported token', 422);
  return Number(v.data.parsed.info.decimals);
}
