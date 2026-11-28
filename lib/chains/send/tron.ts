import { sha256 } from '@noble/hashes/sha256';
import { keccak_256 } from '@noble/hashes/sha3';
import { createBase58check } from '@scure/base';
import { secp256k1 } from '@noble/curves/secp256k1';
import { ZyvaError } from '@/types';
import { concat, fromHex, recoverOwner, toHex } from './sig';

const b58c = createBase58check(sha256);
const API = 'https://api.trongrid.io';
export const TRON_TOKENS: Record<string, { contract: string; decimals: number }> = {
  USDT: { contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6 },
  USDC: { contract: 'TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8', decimals: 6 },
};

export function tronBytes(addr: string): Uint8Array {
  let raw: Uint8Array;
  try { raw = b58c.decode(addr.trim()); } catch { throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Tron address', 422); }
  if (raw.length !== 21 || raw[0] !== 0x41) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Tron address', 422);
  return raw;
}
export const tronAddressFromPub = (compressed: Uint8Array) => b58c.encode(concat(Uint8Array.of(0x41), keccak_256(secp256k1.ProjectivePoint.fromHex(compressed).toRawBytes(false).subarray(1)).subarray(12)));

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new ZyvaError('CHAIN_UNAVAILABLE', `Tron network is not answering (${r.status}). Try again in a moment.`, 503);
  return r.json() as Promise<T>;
}

export interface TronTx { visible?: boolean; txID: string; raw_data: any; raw_data_hex: string }
export interface TronPlan { kind: 'tron'; from: string; tx: TronTx; hashes: string[] }

/** The node builds the transaction; we do not trust it. We re-check what it will do before anyone signs. */
export function checkTronTx(tx: TronTx, expect: { from: string; to: string; amount: bigint; contract?: string; note?: string }): void {
  const noteHex = expect.note ? toHex(new TextEncoder().encode(expect.note)) : undefined;
  if ((tx.raw_data?.data ?? undefined) !== noteHex) throw new ZyvaError('TX_MISMATCH', 'Transaction note does not match', 502);
  if (toHex(sha256(fromHex(tx.raw_data_hex))) !== tx.txID.toLowerCase()) throw new ZyvaError('TX_MISMATCH', 'Transaction id does not match its contents', 502);
  const c = tx.raw_data?.contract?.[0];
  const v = c?.parameter?.value;
  if (!c || !v) throw new ZyvaError('TX_MISMATCH', 'Unexpected transaction shape', 502);
  if (!expect.contract) {
    if (c.type !== 'TransferContract' || v.owner_address !== expect.from || v.to_address !== expect.to || BigInt(v.amount) !== expect.amount) throw new ZyvaError('TX_MISMATCH', 'Transaction does not match this withdrawal', 502);
  } else {
    const data = '0xa9059cbb'.slice(2) + toHex(tronBytes(expect.to).subarray(1)).padStart(64, '0') + expect.amount.toString(16).padStart(64, '0');
    if (c.type !== 'TriggerSmartContract' || v.owner_address !== expect.from || v.contract_address !== expect.contract || String(v.data).toLowerCase() !== data || BigInt(v.call_value ?? 0) !== 0n) throw new ZyvaError('TX_MISMATCH', 'Transaction does not match this withdrawal', 502);
  }
}

export async function planTron(from: string, to: string, amount: bigint, token?: { contract: string }, note?: string): Promise<TronPlan> {
  tronBytes(from); tronBytes(to);
  let tx: TronTx;
  if (!token) {
    tx = await post<TronTx>('/wallet/createtransaction', { owner_address: from, to_address: to, amount: Number(amount), visible: true, ...(note ? { extra_data: toHex(new TextEncoder().encode(note)) } : {}) });
  } else {
    const parameter = toHex(tronBytes(to).subarray(1)).padStart(64, '0') + amount.toString(16).padStart(64, '0');
    const r = await post<{ transaction?: TronTx; result?: { result?: boolean } }>('/wallet/triggersmartcontract', {
      owner_address: from, contract_address: token.contract, function_selector: 'transfer(address,uint256)', parameter, fee_limit: 100_000_000, call_value: 0, visible: true });
    if (!r.transaction) throw new ZyvaError('CHAIN_UNAVAILABLE', 'Tron could not prepare that transfer', 502);
    tx = r.transaction;
  }
  if (!tx?.txID) throw new ZyvaError('CHAIN_UNAVAILABLE', 'Tron could not prepare that transfer', 502);
  checkTronTx(tx, { from, to, amount, contract: token?.contract, note });
  return { kind: 'tron', from, tx, hashes: [tx.txID.toLowerCase()] };
}

/** Attach the wallet signature (r||s||v, v = 0/1) and broadcast. */
export function signedTron(plan: TronPlan, sigHex: string): TronTx & { signature: string[] } {
  const me = tronBytes(plan.from);
  const { sig, recovery } = recoverOwner(fromHex(plan.hashes[0]), sigHex, (p) => toHex(tronBytes(tronAddressFromPub(p))) === toHex(me));
  return { ...plan.tx, signature: [sig.toCompactHex() + recovery.toString(16).padStart(2, '0')] };
}
export async function broadcastTron(tx: unknown): Promise<string> {
  const r = await post<{ result?: boolean; txid?: string; code?: string; message?: string }>('/wallet/broadcasttransaction', tx);
  if (!r.result) throw new ZyvaError('BROADCAST_FAILED', `Tron refused the transaction: ${r.code ?? ''} ${r.message ? Buffer.from(r.message, 'hex').toString() : ''}`.trim(), 502);
  return r.txid as string;
}
export async function tronStatus(txid: string): Promise<'confirmed' | 'failed' | 'pending'> {
  const r = await post<{ blockNumber?: number; receipt?: { result?: string }; result?: string }>('/wallet/gettransactioninfobyid', { value: txid });
  if (!r.blockNumber) return 'pending';
  if (r.result === 'FAILED' || (r.receipt?.result && r.receipt.result !== 'SUCCESS')) return 'failed';
  return 'confirmed';
}
export async function tronBalances(addr: string): Promise<{ trx: bigint; tokens: Record<string, bigint> }> {
  const r = await fetch(`${API}/v1/accounts/${addr}`, { signal: AbortSignal.timeout(10_000) }).then((x) => x.json()) as { data?: { balance?: number; trc20?: Record<string, string>[] }[] };
  const a = r.data?.[0];
  const tokens: Record<string, bigint> = {};
  for (const m of a?.trc20 ?? []) for (const [c, v] of Object.entries(m)) for (const [sym, t] of Object.entries(TRON_TOKENS)) if (t.contract === c) tokens[sym] = BigInt(v);
  return { trx: BigInt(a?.balance ?? 0), tokens };
}
