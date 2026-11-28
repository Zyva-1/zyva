import { blake2b } from '@noble/hashes/blake2b';
import { bech32 } from '@scure/base';
import { ZyvaError } from '@/types';
import { concat, fromHex, toHex } from './sig';
import { bound, jfetch, parsePub } from './ed';
import { cardanoAddress } from '@/lib/wallet/derive';

const KOIOS = 'https://api.koios.rest/api/v1';
const MIN_UTXO = 1_000_000n;

// ---- the small slice of CBOR a simple ADA payment needs ----
const head = (major: number, n: number | bigint): Uint8Array => {
  const v = BigInt(n);
  if (v < 24n) return Uint8Array.of((major << 5) | Number(v));
  if (v < 256n) return Uint8Array.of((major << 5) | 24, Number(v));
  if (v < 65536n) return Uint8Array.of((major << 5) | 25, Number(v >> 8n), Number(v & 255n));
  if (v < 4294967296n) return Uint8Array.of((major << 5) | 26, Number((v >> 24n) & 255n), Number((v >> 16n) & 255n), Number((v >> 8n) & 255n), Number(v & 255n));
  const o = new Uint8Array(9); o[0] = (major << 5) | 27; let x = v; for (let i = 8; i >= 1; i--) { o[i] = Number(x & 255n); x >>= 8n; } return o;
};
const uint = (n: number | bigint) => head(0, n);
/** Amounts that may grow after fee calculation are always written as 4 bytes, so the transaction size does not change. */
const uint32 = (n: bigint) => Uint8Array.of(0x1a, Number((n >> 24n) & 255n), Number((n >> 16n) & 255n), Number((n >> 8n) & 255n), Number(n & 255n));
const bytes = (b: Uint8Array) => concat(head(2, b.length), b);
const arr = (...items: Uint8Array[]) => concat(head(4, items.length), ...items);
const map = (...pairs: [Uint8Array, Uint8Array][]) => concat(head(5, pairs.length), ...pairs.flatMap(([k, v]) => [k, v]));

export function adaAddressBytes(addr: string): Uint8Array {
  try {
    const d = bech32.decode(addr.trim() as `${string}1${string}`, 120);
    const b = Uint8Array.from(bech32.fromWords(d.words));
    if (d.prefix !== 'addr' || b.length < 29 || (b[0] & 0x0f) !== 1 || (b[0] >> 4) > 7) throw new Error('x');
    return b;
  } catch { throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Cardano address', 422); }
}
export const isAdaAddress = (a: string) => { try { adaAddressBytes(a); return true; } catch { return false; } };

export interface Utxo { tx_hash: string; tx_index: number; value: string; asset_list?: unknown[] }
export interface AdaPlan { kind: 'cardano'; from: string; pk: string; body: string; fee: string; hashes: string[] }

export function buildBody(inputs: Utxo[], dest: Uint8Array, change: Uint8Array, amount: bigint, fee: bigint, ttl: number, total: bigint) {
  const rest = total - amount - fee;
  const outs = [arr(bytes(dest), uint32(amount))];
  if (rest > 0n) outs.push(arr(bytes(change), uint32(rest)));
  return map(
    [uint(0), arr(...inputs.map((u) => arr(bytes(fromHex(u.tx_hash)), uint(u.tx_index))))],
    [uint(1), arr(...outs)],
    [uint(2), uint32(fee)],
    [uint(3), uint32(BigInt(ttl))],
  );
}
export const adaTxBytes = (body: Uint8Array, vkey: Uint8Array, sig: Uint8Array) => arr(body, map([uint(0), arr(arr(bytes(vkey), bytes(sig)))]), Uint8Array.of(0xf5), Uint8Array.of(0xf6));

export function planAda(a: { from: string; to: string; amount: bigint; publicKey?: string; utxos: Utxo[]; feeA: number; feeB: number; tip: number }): AdaPlan {
  const pub = parsePub(a.publicKey, 32);
  bound(cardanoAddress(toHex(pub)) === a.from);
  const dest = adaAddressBytes(a.to), change = adaAddressBytes(a.from);
  if (a.amount < MIN_UTXO) throw new ZyvaError('AMOUNT_TOO_SMALL', 'Cardano needs at least 1 ADA per transfer', 422);
  const pure = a.utxos.filter((u) => !(u.asset_list?.length)).sort((x, y) => Number(BigInt(y.value) - BigInt(x.value)));
  const picked: Utxo[] = []; let total = 0n;
  const feeFor = (n: number) => BigInt(a.feeB) + BigInt(a.feeA) * BigInt(160 + n * 40 + 130) + 2000n; // generous size estimate, keeps us above the real minimum
  for (const u of pure) { picked.push(u); total += BigInt(u.value); if (total >= a.amount + feeFor(picked.length) + MIN_UTXO) break; }
  let fee = feeFor(picked.length);
  if (!picked.length || total < a.amount + fee) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Not enough ADA (about 0.2 ADA is needed for the network fee, and coins that hold tokens are not used)', 409);
  let rest = total - a.amount - fee;
  if (rest > 0n && rest < MIN_UTXO) { fee += rest; rest = 0n; }
  const ttl = a.tip + 7200;
  const body = buildBody(picked, dest, change, a.amount, fee, ttl, total);
  return { kind: 'cardano', from: a.from, pk: toHex(pub), body: toHex(body), fee: fee.toString(), hashes: [toHex(blake2b(body, { dkLen: 32 }))] };
}
export async function planAdaLive(a: { from: string; to: string; amount: bigint; publicKey?: string }): Promise<AdaPlan> {
  const [utxos, params, tip] = await Promise.all([
    jfetch<Utxo[]>(`${KOIOS}/address_utxos`, { method: 'POST', body: JSON.stringify({ _addresses: [a.from] }) }, 'Cardano'),
    jfetch<{ min_fee_a: number; min_fee_b: number }[]>(`${KOIOS}/epoch_params?limit=1`, undefined, 'Cardano'),
    jfetch<{ abs_slot: number }[]>(`${KOIOS}/tip`, undefined, 'Cardano'),
  ]);
  return planAda({ ...a, utxos, feeA: params[0].min_fee_a, feeB: params[0].min_fee_b, tip: tip[0].abs_slot });
}
export async function submitAda(plan: AdaPlan, sigHex: string): Promise<string> {
  const sig = fromHex(sigHex).subarray(0, 64);
  const tx = adaTxBytes(fromHex(plan.body), fromHex(plan.pk), sig);
  const r = await fetch(`${KOIOS}/submittx`, { method: 'POST', headers: { 'content-type': 'application/cbor' }, body: tx, signal: AbortSignal.timeout(15_000) });
  const t = await r.text();
  if (!r.ok) throw new ZyvaError('BROADCAST_FAILED', `Cardano refused the transaction: ${t.slice(0, 160)}`, 502);
  return JSON.parse(t) as string;
}
export async function adaStatus(hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  const r = await jfetch<{ tx_hash: string; num_confirmations?: number }[]>(`${KOIOS}/tx_status`, { method: 'POST', body: JSON.stringify({ _tx_hashes: [hash] }) }, 'Cardano');
  return (r[0]?.num_confirmations ?? 0) > 0 ? 'confirmed' : 'pending';
}
export async function adaBalance(addr: string): Promise<bigint> {
  const j = await jfetch<{ balance: string }[]>(`${KOIOS}/address_info`, { method: 'POST', body: JSON.stringify({ _addresses: [addr] }) }, 'Cardano');
  return BigInt(j[0]?.balance ?? '0');
}
