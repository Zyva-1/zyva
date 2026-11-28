import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { SystemProgram, TransactionInstruction, PublicKey } from '@solana/web3.js';
import { createTransferCheckedInstruction, createCloseAccountInstruction, TOKEN_PROGRAM_ID } from '@solana/spl-token';
const raw = (disc: number) => new TransactionInstruction({ programId: TOKEN_PROGRAM_ID, keys: [], data: Buffer.from([disc, 0, 0, 0, 0, 0, 0, 0, 0]) });
import { guardInstructions, isValidSolanaAddress } from '@/lib/solana/guard';

const rnd = () => new PublicKey(crypto.randomBytes(32));
const user = rnd();
const fee = rnd();
const feeAta = rnd();
const wsolAta = rnd();
const evil = rnd();
const ctx = { user: user.toBase58(), feeAccount: fee.toBase58(), feeTokenAccount: feeAta.toBase58(), userWsolAta: wsolAta.toBase58() };
const mint = rnd();

describe('instruction guard', () => {
  it('allows fee transfer and wsol wrap', () => {
    expect(() => guardInstructions([
      SystemProgram.transfer({ fromPubkey: user, toPubkey: fee, lamports: 1000n }),
      SystemProgram.transfer({ fromPubkey: user, toPubkey: wsolAta, lamports: 1000n }),
    ], ctx)).not.toThrow();
  });
  it('blocks system transfer to a stranger', () => {
    expect(() => guardInstructions([SystemProgram.transfer({ fromPubkey: user, toPubkey: evil, lamports: 1n })], ctx)).toThrow(/unexpected destination/);
  });
  it('blocks system transfer not from the user', () => {
    expect(() => guardInstructions([SystemProgram.transfer({ fromPubkey: evil, toPubkey: fee, lamports: 1n })], ctx)).toThrow(/originate/);
  });
  it('blocks foreign programs', () => {
    const ix = new TransactionInstruction({ programId: evil, keys: [], data: Buffer.alloc(0) });
    expect(() => guardInstructions([ix], ctx)).toThrow(/not allowed/);
  });
  it('blocks token approvals and authority changes', () => {
    expect(() => guardInstructions([raw(4)], ctx)).toThrow(/Forbidden/);
    expect(() => guardInstructions([raw(6)], ctx)).toThrow(/Forbidden/);
  });
  it('allows token fee transfer only to the fee ATA', () => {
    expect(() => guardInstructions([createTransferCheckedInstruction(wsolAta, mint, feeAta, user, 5n, 6)], ctx)).not.toThrow();
    expect(() => guardInstructions([createTransferCheckedInstruction(wsolAta, mint, evil, user, 5n, 6)], ctx)).toThrow(/unexpected destination/);
  });
  it('close account must refund the user', () => {
    expect(() => guardInstructions([createCloseAccountInstruction(wsolAta, user, user)], ctx)).not.toThrow();
    expect(() => guardInstructions([createCloseAccountInstruction(wsolAta, evil, user)], ctx)).toThrow(/third party/);
  });
});

describe('address validation', () => {
  it('accepts real, rejects junk', () => {
    expect(isValidSolanaAddress(user.toBase58())).toBe(true);
    expect(isValidSolanaAddress('not-an-address')).toBe(false);
    expect(isValidSolanaAddress('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toBe(false);
    expect(isValidSolanaAddress('')).toBe(false);
  });
});

describe('Pump.fun program in the guard', () => {
  const pump = new TransactionInstruction({ programId: new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'), keys: [], data: Buffer.from([1]) });
  it('is refused on a normal (Jupiter) trade', () => {
    expect(() => guardInstructions([pump], ctx)).toThrow(/Program not allowed/);
  });
  it('is allowed only when the trade is routed to the curve', () => {
    expect(() => guardInstructions([pump], { ...ctx, extraPrograms: ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'] })).not.toThrow();
  });
});
