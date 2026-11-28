import { sha512 } from '@noble/hashes/sha512';
import { sha256 } from '@noble/hashes/sha256';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { secp256k1 } from '@noble/curves/secp256k1';
import { encode, encodeForSigning } from 'ripple-binary-codec';
import { encodeAccountID, decodeAccountID, isValidClassicAddress } from 'ripple-address-codec';
import { ZyvaError } from '@/types';
import { fromHex, toHex } from './sig';
import { bound, parsePub } from './ed';

const RPCS = ['https://xrplcluster.com/', 'https://s1.ripple.com:51234/'];
async function rpc<T = any>(method: string, params: Record<string, unknown>): Promise<T> {
  let last = 'no answer';
  for (const u of RPCS) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }), signal: AbortSignal.timeout(10_000) });
      const j = (await r.json()) as { result?: any };
      if (j.result) return j.result as T;
    } catch (e) { last = (e as Error).message; }
  }
  throw new ZyvaError('CHAIN_UNAVAILABLE', `XRP Ledger is not answering (${last}). Try again in a moment.`, 503);
}
export const xrpAddressFromPub = (pub: Uint8Array) => encodeAccountID(ripemd160(sha256(pub)));
export const isXrpAddress = (a: string) => isValidClassicAddress(a);
void decodeAccountID;

export interface XrpPlan { kind: 'xrp'; from: string; pk: string; tx: Record<string, unknown>; ed: boolean; hashes: string[] }

/** The digest XRPL signs: first half of SHA-512 over the signing prefix + serialized fields (secp256k1). Ed25519 keys sign the bytes themselves. */
export function xrpSigningHashes(tx: Record<string, unknown>, ed: boolean): string[] {
  const bytes = fromHex(encodeForSigning(tx as any));
  return [toHex(ed ? bytes : sha512(bytes).slice(0, 32))];
}

export async function planXrp(a: { from: string; to: string; amount: bigint; publicKey?: string; memo?: string; note?: string }): Promise<XrpPlan> {
  const pub = parsePub(a.publicKey, 33);
  const ed = pub[0] === 0xed;
  bound(xrpAddressFromPub(pub) === a.from);
  const tag = a.memo ? Number(a.memo) : undefined;
  if (tag !== undefined && (!Number.isInteger(tag) || tag < 0 || tag > 4294967295)) throw new ZyvaError('INVALID_MEMO', 'Destination tag must be a whole number', 422);
  const [info, fee, server] = await Promise.all([
    rpc<any>('account_info', { account: a.from, ledger_index: 'current' }),
    rpc<any>('fee', {}),
    rpc<any>('server_info', {}),
  ]);
  if (!info.account_data) throw new ZyvaError('INSUFFICIENT_BALANCE', 'This wallet has not been activated on the XRP Ledger yet (it needs its first XRP)', 409);
  const feeDrops = BigInt(fee.drops?.open_ledger_fee ?? '12') > 10000n ? 10000n : BigInt(fee.drops?.open_ledger_fee ?? '12') + 2n;
  const reserve = BigInt(Math.round(Number(server.info?.validated_ledger?.reserve_base_xrp ?? 1) * 1e6)) + BigInt(info.account_data.OwnerCount ?? 0) * BigInt(Math.round(Number(server.info?.validated_ledger?.reserve_inc_xrp ?? 0.2) * 1e6));
  if (BigInt(info.account_data.Balance) < a.amount + feeDrops + reserve) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (XRP must keep a small reserve in the wallet)', 409);
  const dest = await fetch(RPCS[0], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'account_info', params: [{ account: a.to, ledger_index: 'validated' }] }), signal: AbortSignal.timeout(10_000) }).then((r) => r.json()).catch(() => null) as any;
  if (dest?.result?.error === 'actNotFound' && a.amount < 1_000_000n) throw new ZyvaError('AMOUNT_TOO_SMALL', 'That address is not active yet: the first payment to it must be at least 1 XRP', 422);
  const tx: Record<string, unknown> = {
    TransactionType: 'Payment', Account: a.from, Destination: a.to, Amount: a.amount.toString(), Fee: feeDrops.toString(),
    Sequence: info.account_data.Sequence, LastLedgerSequence: Number(info.ledger_current_index) + 30, SigningPubKey: toHex(pub).toUpperCase(),
    ...(tag !== undefined ? { DestinationTag: tag } : {}),
    ...(a.note ? { Memos: [{ Memo: { MemoData: toHex(new TextEncoder().encode(a.note)).toUpperCase() } }] } : {}),
  };
  return { kind: 'xrp', from: a.from, pk: toHex(pub), tx, ed, hashes: xrpSigningHashes(tx, ed) };
}
export async function submitXrp(plan: XrpPlan, sigHex: string): Promise<string> {
  const raw = fromHex(sigHex);
  const der = plan.ed ? raw.subarray(0, 64) : secp256k1.Signature.fromCompact(toHex(raw.subarray(0, 64))).normalizeS().toDERRawBytes();
  const signed = { ...plan.tx, TxnSignature: toHex(der).toUpperCase() };
  const blob = encode(signed as any);
  const res = await rpc<any>('submit', { tx_blob: blob });
  const code = String(res.engine_result ?? '');
  if (!/^(tesSUCCESS|terQUEUED)$/.test(code)) throw new ZyvaError('BROADCAST_FAILED', `XRP Ledger refused the payment: ${code} ${res.engine_result_message ?? ''}`.trim(), 502);
  return (res.tx_json?.hash ?? res.hash) as string;
}
export async function xrpStatus(hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  const r = await rpc<any>('tx', { transaction: hash });
  if (r.error === 'txnNotFound') return 'pending';
  if (!r.validated) return 'pending';
  return r.meta?.TransactionResult === 'tesSUCCESS' ? 'confirmed' : 'failed';
}
export async function xrpBalance(addr: string): Promise<bigint> {
  const r = await rpc<any>('account_info', { account: addr, ledger_index: 'validated' });
  return BigInt(r.account_data?.Balance ?? 0);
}
