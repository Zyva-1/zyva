import { PublicKey, type TransactionInstruction } from '@solana/web3.js';
import {
  ATA_PROGRAM, COMPUTE_BUDGET_PROGRAM, JUPITER_PROGRAM, SYSTEM_PROGRAM, TOKEN_2022_PROGRAM, TOKEN_PROGRAM,
} from '@/lib/solana/constants';
import { ZyvaError } from '@/types';

/**
 * Pre-sign instruction guard (runs on top-level instructions before we ask Privy to sign).
 * Blocks anything outside the quoted route: foreign programs, token approvals / authority changes,
 * transfers to anything but the Zyva fee account, account closes that pay out to a third party.
 * Defence in depth on top of simulation and Privy's own session-signer policy.
 */
export interface GuardContext {
  user: string;
  feeAccount: string;      // Zyva fee wallet (system account)
  feeTokenAccount?: string; // Zyva fee ATA for the fee mint (USDC)
  userWsolAta: string;
  /** Extra programs this specific trade may call (e.g. Pump.fun for a bonding-curve trade). */
  extraPrograms?: string[];
}

const ALLOWED_PROGRAMS = new Set([
  COMPUTE_BUDGET_PROGRAM, SYSTEM_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, ATA_PROGRAM, JUPITER_PROGRAM,
]);

// SPL token instruction discriminators we refuse outright
const TOKEN_FORBIDDEN = new Set([4 /*Approve*/, 6 /*SetAuthority*/, 7 /*MintTo*/, 8 /*Burn*/, 10, 11, 13 /*ApproveChecked*/, 14, 15]);

export function guardInstructions(ixs: TransactionInstruction[], ctx: GuardContext): void {
  const fail = (m: string): never => {
    throw new ZyvaError('UNEXPECTED_INSTRUCTION', m, 422);
  };
  for (const ix of ixs) {
    const pid = ix.programId.toBase58();
    if (!ALLOWED_PROGRAMS.has(pid) && !ctx.extraPrograms?.includes(pid)) fail(`Program not allowed: ${pid}`);

    if (pid === SYSTEM_PROGRAM) {
      const type = ix.data.length >= 4 ? new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength).getUint32(0, true) : -1;
      if (type !== 2) fail('Only system transfers are allowed');
      const dest = ix.keys[1]?.pubkey.toBase58();
      const src = ix.keys[0]?.pubkey.toBase58();
      if (src !== ctx.user) fail('System transfer must originate from the user wallet');
      if (dest !== ctx.feeAccount && dest !== ctx.userWsolAta) fail('System transfer to an unexpected destination');
    }

    if (pid === TOKEN_PROGRAM || pid === TOKEN_2022_PROGRAM) {
      const type = ix.data[0];
      if (TOKEN_FORBIDDEN.has(type)) fail(`Forbidden token instruction ${type}`);
      if (type === 3) {
        // Transfer: [source, destination, owner]
        if (ix.keys[1]?.pubkey.toBase58() !== ctx.feeTokenAccount) fail('Token transfer to an unexpected destination');
      }
      if (type === 12) {
        // TransferChecked: [source, mint, destination, owner]
        if (ix.keys[2]?.pubkey.toBase58() !== ctx.feeTokenAccount) fail('Token transfer to an unexpected destination');
      }
      if (type === 9) {
        // CloseAccount: [account, destination, owner] — rent must go back to the user
        if (ix.keys[1]?.pubkey.toBase58() !== ctx.user) fail('Account close pays out to a third party');
      }
    }
  }
}

export const isValidSolanaAddress = (s: string): boolean => {
  try {
    const pk = new PublicKey(s);
    return pk.toBase58() === s && s.length >= 32 && s.length <= 44;
  } catch {
    return false;
  }
};
