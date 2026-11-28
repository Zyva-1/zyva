import { sha256 } from '@noble/hashes/sha256';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { bech32, bech32m, createBase58check } from '@scure/base';
import { ZyvaError } from '@/types';
import { concat, fromHex, recoverOwner, toHex } from './sig';

/** Bitcoin, Litecoin and Dogecoin: one code path, different address rules and data sources. */
type Kind = 'bitcoin' | 'litecoin' | 'dogecoin';
interface Net { hrp: string | null; p2pkh: number; p2sh: number; segwit: boolean; decimals: 8; symbol: string; dust: bigint }
export const UTXO_NETS: Record<Kind, Net> = {
  bitcoin: { hrp: 'bc', p2pkh: 0x00, p2sh: 0x05, segwit: true, decimals: 8, symbol: 'BTC', dust: 546n },
  litecoin: { hrp: 'ltc', p2pkh: 0x30, p2sh: 0x32, segwit: true, decimals: 8, symbol: 'LTC', dust: 546n },
  dogecoin: { hrp: null, p2pkh: 0x1e, p2sh: 0x16, segwit: false, decimals: 8, symbol: 'DOGE', dust: 1_000_000n },
};
export const isUtxoChain = (c: string): c is Kind => c in UTXO_NETS;

const b58c = createBase58check(sha256);
const dsha = (b: Uint8Array) => sha256(sha256(b));
const hash160 = (b: Uint8Array) => ripemd160(sha256(b));
const le = (n: bigint | number, bytes: number) => { let v = BigInt(n); const o = new Uint8Array(bytes); for (let i = 0; i < bytes; i++) { o[i] = Number(v & 0xffn); v >>= 8n; } return o; };
const varint = (n: number) => (n < 0xfd ? Uint8Array.of(n) : concat(Uint8Array.of(0xfd), le(n, 2)));
const push = (b: Uint8Array) => concat(varint(b.length), b);

/** Address -> output script. Rejects anything that is not a normal pay-to-key-hash / script-hash / segwit address for this coin. */
export function addressToScript(chain: Kind, addr: string): Uint8Array {
  const n = UTXO_NETS[chain];
  const a = addr.trim();
  if (n.hrp && a.toLowerCase().startsWith(n.hrp + '1')) {
    let d: { prefix: string; words: number[] };
    let isM = false;
    try { d = bech32.decode(a as `${string}1${string}`, 120); } catch { try { d = bech32m.decode(a as `${string}1${string}`, 120); isM = true; } catch { throw new ZyvaError('INVALID_ADDRESS', 'Not a valid address', 422); } }
    if (d.prefix !== n.hrp) throw new ZyvaError('INVALID_ADDRESS', `Not a ${chain} address`, 422);
    const ver = d.words[0];
    const prog = Uint8Array.from(bech32.fromWords(d.words.slice(1)));
    if (ver === 0 && isM) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid address', 422);
    if (ver !== 0 && !isM) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid address', 422);
    if (ver === 0 && prog.length !== 20 && prog.length !== 32) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid address', 422);
    if (ver > 16 || prog.length < 2 || prog.length > 40) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid address', 422);
    return concat(Uint8Array.of(ver === 0 ? 0x00 : 0x50 + ver), push(prog));
  }
  let raw: Uint8Array;
  try { raw = b58c.decode(a); } catch { throw new ZyvaError('INVALID_ADDRESS', `Not a valid ${chain} address`, 422); }
  if (raw.length !== 21) throw new ZyvaError('INVALID_ADDRESS', `Not a valid ${chain} address`, 422);
  if (raw[0] === n.p2pkh) return concat(Uint8Array.of(0x76, 0xa9, 0x14), raw.subarray(1), Uint8Array.of(0x88, 0xac));
  if (raw[0] === n.p2sh) return concat(Uint8Array.of(0xa9, 0x14), raw.subarray(1), Uint8Array.of(0x87));
  throw new ZyvaError('INVALID_ADDRESS', `Not a ${chain} address`, 422);
}
/** The wallet's own 20-byte key hash, read from its own address. */
export function ownKeyHash(chain: Kind, addr: string): Uint8Array {
  const s = addressToScript(chain, addr);
  if (s.length === 22 && s[0] === 0 && s[1] === 20) return s.subarray(2);
  if (s.length === 25 && s[0] === 0x76) return s.subarray(3, 23);
  throw new ZyvaError('WALLET_NOT_READY', 'Wallet address is not a key-hash address', 409);
}

export interface Utxo { txid: string; vout: number; value: string; script: string }
export interface UtxoPlan {
  kind: 'utxo'; chain: Kind; from: string; inputs: Utxo[]; outputs: { script: string; value: string }[]; fee: string; hashes: string[];
}

// ---------- serialization ----------
interface Out { script: Uint8Array; value: bigint }
const outpoint = (u: Utxo) => concat(fromHex(u.txid).reverse(), le(u.vout, 4));
const serOut = (o: Out) => concat(le(o.value, 8), push(o.script));

function serialize(inputs: Utxo[], outs: Out[], scriptSigs: (Uint8Array | null)[], witnesses: (Uint8Array[] | null)[] | null): Uint8Array {
  const parts: Uint8Array[] = [le(1, 4)];
  if (witnesses) parts.push(Uint8Array.of(0, 1));
  parts.push(varint(inputs.length));
  inputs.forEach((u, i) => parts.push(outpoint(u), push(scriptSigs[i] ?? new Uint8Array()), le(0xffffffff, 4)));
  parts.push(varint(outs.length), ...outs.map(serOut));
  if (witnesses) for (const w of witnesses) parts.push(varint(w?.length ?? 0), ...(w ?? []).map(push));
  parts.push(le(0, 4));
  return concat(...parts);
}

/** What each input must sign (SIGHASH_ALL). Segwit: BIP143. Dogecoin: the original legacy digest. */
export function sighashes(chain: Kind, inputs: Utxo[], outs: Out[], keyHash: Uint8Array): Uint8Array[] {
  if (!UTXO_NETS[chain].segwit) {
    return inputs.map((_, i) => dsha(concat(serialize(inputs, outs, inputs.map((__, j) => (j === i ? fromHex(inputs[i].script) : null)), null), le(1, 4))));
  }
  const hashPrevouts = dsha(concat(...inputs.map(outpoint)));
  const hashSequence = dsha(concat(...inputs.map(() => le(0xffffffff, 4))));
  const hashOutputs = dsha(concat(...outs.map(serOut)));
  const scriptCode = concat(Uint8Array.of(0x76, 0xa9, 0x14), keyHash, Uint8Array.of(0x88, 0xac));
  return inputs.map((u) => dsha(concat(le(1, 4), hashPrevouts, hashSequence, outpoint(u), push(scriptCode), le(BigInt(u.value), 8), le(0xffffffff, 4), hashOutputs, le(0, 4), le(1, 4))));
}

// ---------- fetching ----------
async function jget<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new ZyvaError('CHAIN_UNAVAILABLE', `The network data source is not answering (${r.status}). Try again in a moment.`, 503);
  return r.json() as Promise<T>;
}
export async function fetchUtxos(chain: Kind, addr: string): Promise<Utxo[]> {
  const script = toHex(addressToScript(chain, addr));
  if (chain === 'bitcoin') {
    const j = await jget<{ txid: string; vout: number; value: number; status: { confirmed: boolean } }[]>(`https://mempool.space/api/address/${addr}/utxo`);
    return j.filter((u) => u.status.confirmed).map((u) => ({ txid: u.txid, vout: u.vout, value: String(u.value), script }));
  }
  const sym = chain === 'litecoin' ? 'ltc' : 'doge';
  const j = await jget<{ txrefs?: { tx_hash: string; tx_output_n: number; value: number }[] }>(`https://api.blockcypher.com/v1/${sym}/main/addrs/${addr}?unspentOnly=true&confirmations=1&limit=200`);
  return (j.txrefs ?? []).filter((u) => u.tx_output_n >= 0).map((u) => ({ txid: u.tx_hash, vout: u.tx_output_n, value: String(u.value), script }));
}
/** Satoshis per vbyte (per byte for Dogecoin). */
export async function feeRate(chain: Kind): Promise<number> {
  try {
    if (chain === 'bitcoin') return Math.max(2, (await jget<{ halfHourFee: number }>('https://mempool.space/api/v1/fees/recommended')).halfHourFee);
    const sym = chain === 'litecoin' ? 'ltc' : 'doge';
    const j = await jget<{ medium_fee_per_kb: number }>(`https://api.blockcypher.com/v1/${sym}/main`);
    const perByte = Math.ceil(j.medium_fee_per_kb / 1000);
    return Math.max(chain === 'dogecoin' ? 1000 : 2, perByte);
  } catch { return chain === 'bitcoin' ? 10 : chain === 'litecoin' ? 10 : 1000; }
}
export async function broadcastUtxo(chain: Kind, hex: string): Promise<string> {
  const post = async (url: string, body: string, json: boolean) => {
    const r = await fetch(url, { method: 'POST', body, headers: json ? { 'content-type': 'application/json' } : {}, signal: AbortSignal.timeout(15_000) });
    const t = await r.text();
    if (!r.ok) throw new ZyvaError('BROADCAST_FAILED', `The network refused the transaction: ${t.slice(0, 160)}`, 502);
    return t;
  };
  if (chain === 'bitcoin') return (await post('https://mempool.space/api/tx', hex, false)).trim();
  const sym = chain === 'litecoin' ? 'ltc' : 'doge';
  const j = JSON.parse(await post(`https://api.blockcypher.com/v1/${sym}/main/txs/push`, JSON.stringify({ tx: hex }), true)) as { tx?: { hash: string } };
  if (!j.tx?.hash) throw new ZyvaError('BROADCAST_FAILED', 'The network did not accept the transaction', 502);
  return j.tx.hash;
}

// ---------- plan: pick coins, add change, work out what to sign ----------
const vbytes = (chain: Kind, nIn: number, nOut: number) => (UTXO_NETS[chain].segwit ? Math.ceil(10.5 + nIn * 68 + nOut * 31) : 10 + nIn * 148 + nOut * 34);

/** OP_RETURN output script carrying a short note (THORChain swap instructions travel this way). */
export function opReturnScript(memo: string): Uint8Array {
  const d = new TextEncoder().encode(memo);
  if (d.length === 0 || d.length > 80) throw new ZyvaError('INVALID_MEMO', 'Swap note is too long for this network', 422);
  return d.length <= 75 ? concat(Uint8Array.of(0x6a, d.length), d) : concat(Uint8Array.of(0x6a, 0x4c, d.length), d);
}

export function planSend(chain: Kind, from: string, to: string, amount: bigint, utxos: Utxo[], rate: number, sendAll = false, opReturn?: string): UtxoPlan {
  const net = UTXO_NETS[chain];
  const dest = addressToScript(chain, to);
  const change = addressToScript(chain, from);
  const sorted = [...utxos].sort((a, b) => Number(BigInt(b.value) - BigInt(a.value)));
  const note = opReturn ? opReturnScript(opReturn) : null;
  const extra = note ? note.length + 9 : 0;
  const picked: Utxo[] = [];
  let total = 0n;
  let fee = 0n;
  for (const u of sorted) {
    picked.push(u); total += BigInt(u.value);
    fee = BigInt(Math.ceil((vbytes(chain, picked.length, 2) + extra) * rate));
    if (total >= amount + fee) break;
  }
  fee = BigInt(Math.ceil((vbytes(chain, picked.length, 2) + extra) * rate));
  if (!picked.length || total < amount + fee) throw new ZyvaError('INSUFFICIENT_BALANCE', `Not enough ${net.symbol} to cover the amount and the network fee`, 409);
  if (amount < net.dust) throw new ZyvaError('AMOUNT_TOO_SMALL', `That amount is below the minimum the network accepts`, 422);
  const outs: Out[] = [{ script: dest, value: amount }];
  if (note) outs.push({ script: note, value: 0n });
  let remainder = total - amount - fee;
  if (remainder >= net.dust) outs.push({ script: change, value: remainder });
  else fee += remainder, remainder = 0n; // too small to be worth a change output: goes to the miners
  void sendAll;
  const hashes = sighashes(chain, picked, outs, ownKeyHash(chain, from));
  return {
    kind: 'utxo', chain, from, inputs: picked, fee: fee.toString(),
    outputs: outs.map((o) => ({ script: toHex(o.script), value: o.value.toString() })),
    hashes: hashes.map(toHex),
  };
}

/** Put the wallet's signatures into the transaction. Recomputes everything from the stored plan, so the client cannot change what is sent. */
export function assemble(plan: UtxoPlan, signatures: string[]): { hex: string } {
  if (signatures.length !== plan.inputs.length) throw new ZyvaError('INVALID_SIGNATURE', 'Wrong number of signatures', 422);
  const net = UTXO_NETS[plan.chain];
  const keyHash = ownKeyHash(plan.chain, plan.from);
  const outs: Out[] = plan.outputs.map((o) => ({ script: fromHex(o.script), value: BigInt(o.value) }));
  const digests = sighashes(plan.chain, plan.inputs, outs, keyHash);
  const scriptSigs: (Uint8Array | null)[] = [];
  const wits: (Uint8Array[] | null)[] = [];
  digests.forEach((d, i) => {
    const { sig, pub } = recoverOwner(d, signatures[i], (p) => toHex(hash160(p)) === toHex(keyHash));
    const der = concat(sig.normalizeS().toDERRawBytes(), Uint8Array.of(1));
    if (net.segwit) { scriptSigs.push(null); wits.push([der, pub]); } else { scriptSigs.push(concat(push(der), push(pub))); wits.push(null); }
  });
  return { hex: toHex(serialize(plan.inputs, outs, scriptSigs, net.segwit ? wits : null)) };
}

export async function utxoStatus(chain: Kind, txid: string): Promise<'confirmed' | 'pending'> {
  if (chain === 'bitcoin') return (await jget<{ confirmed: boolean }>(`https://mempool.space/api/tx/${txid}/status`)).confirmed ? 'confirmed' : 'pending';
  const sym = chain === 'litecoin' ? 'ltc' : 'doge';
  return (await jget<{ confirmations?: number }>(`https://api.blockcypher.com/v1/${sym}/main/txs/${txid}`)).confirmations ? 'confirmed' : 'pending';
}
