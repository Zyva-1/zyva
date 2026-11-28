import { sha3_256 } from '@noble/hashes/sha3';
import { ZyvaError } from '@/types';
import { concat, fromHex, toHex } from './sig';
import { bound, jfetch, parsePub } from './ed';

const NODE = 'https://fullnode.mainnet.aptoslabs.com/v1';
export const aptosAddressFromPub = (pub: Uint8Array) => '0x' + toHex(sha3_256(concat(pub, Uint8Array.of(0))));
export const isAptosAddress = (a: string) => /^0x[0-9a-fA-F]{1,64}$/.test(a);
const norm = (a: string) => '0x' + a.replace(/^0x/, '').padStart(64, '0').toLowerCase();

export interface AptosPlan { kind: 'aptos'; from: string; pk: string; raw: Record<string, unknown>; hashes: string[] }

/** The node turns our transaction into the exact bytes to sign; we submit the same JSON, so a signature for any other bytes simply fails. */
export async function planAptos(a: { from: string; to: string; amount: bigint; publicKey?: string }): Promise<AptosPlan> {
  const pub = parsePub(a.publicKey, 32);
  bound(norm(aptosAddressFromPub(pub)) === norm(a.from));
  let acct: { sequence_number: string };
  try { acct = await jfetch(`${NODE}/accounts/${a.from}`); } catch (e) { if ((e as any)?.status === 404) throw new ZyvaError('INSUFFICIENT_BALANCE', 'This wallet has no APT yet', 409); throw e; }
  const [{ gas_estimate }, bal] = await Promise.all([
    jfetch<{ gas_estimate: number }>(`${NODE}/estimate_gas_price`),
    jfetch<number>(`${NODE}/accounts/${a.from}/balance/0x1::aptos_coin::AptosCoin`),
  ]);
  const maxGas = 2000n, price = BigInt(gas_estimate);
  if (BigInt(bal) < a.amount + maxGas * price) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (some APT is kept for the network fee)', 409);
  const raw = {
    sender: a.from, sequence_number: acct.sequence_number, max_gas_amount: maxGas.toString(), gas_unit_price: price.toString(),
    expiration_timestamp_secs: String(Math.floor(Date.now() / 1000) + 600),
    payload: { type: 'entry_function_payload', function: '0x1::aptos_account::transfer', type_arguments: [] as string[], arguments: [a.to, a.amount.toString()] },
  };
  const msg = await jfetch<string>(`${NODE}/transactions/encode_submission`, { method: 'POST', body: JSON.stringify(raw) });
  if (!/^0x[0-9a-fA-F]+$/.test(msg)) throw new ZyvaError('CHAIN_UNAVAILABLE', 'Aptos could not prepare that transfer', 502);
  return { kind: 'aptos', from: a.from, pk: toHex(pub), raw, hashes: [msg.slice(2)] };
}
export async function submitAptos(plan: AptosPlan, sigHex: string): Promise<string> {
  const sig = fromHex(sigHex).subarray(0, 64);
  const r = await jfetch<{ hash: string }>(`${NODE}/transactions`, { method: 'POST', body: JSON.stringify({ ...plan.raw, signature: { type: 'ed25519_signature', public_key: '0x' + plan.pk, signature: '0x' + toHex(sig) } }) }, 'Aptos');
  return r.hash;
}
export async function aptosStatus(hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  try {
    const t = await jfetch<{ type: string; success?: boolean }>(`${NODE}/transactions/by_hash/${hash}`);
    if (t.type === 'pending_transaction') return 'pending';
    return t.success ? 'confirmed' : 'failed';
  } catch (e) { if ((e as any)?.status === 404) return 'pending'; throw e; }
}
export async function aptosBalance(addr: string): Promise<bigint> {
  try { return BigInt(await jfetch<number>(`${NODE}/accounts/${addr}/balance/0x1::aptos_coin::AptosCoin`)); } catch (e) { if ((e as any)?.status === 404) return 0n; throw e; }
}
