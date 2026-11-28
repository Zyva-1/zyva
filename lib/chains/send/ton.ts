import { Address, beginCell, external, internal, SendMode, storeMessage, Cell } from '@ton/core';
import { WalletContractV4, WalletContractV5R1 } from '@ton/ton';
import { ZyvaError } from '@/types';
import { fromHex, toHex } from './sig';
import { bound, jfetch, parsePub } from './ed';

const API = 'https://toncenter.com/api/v2';
export const isTonAddress = (a: string) => { try { Address.parse(a); return true; } catch { return false; } };

/** Privy's TON wallet could be one of a few wallet contract versions. We find the one whose address equals the user's, so the message is built for the contract that really holds the funds. */
export function tonContractFor(pub: Uint8Array, address: string) {
  const publicKey = Buffer.from(pub);
  const me = Address.parse(address);
  const cands = [
    { v: 'v4r2' as const, c: WalletContractV4.create({ workchain: 0, publicKey }) },
    { v: 'v5r1' as const, c: WalletContractV5R1.create({ workchain: 0, publicKey }) },
  ];
  const hit = cands.find((x) => x.c.address.equals(me));
  if (!hit) throw new ZyvaError('WALLET_MISMATCH', 'Zyva does not recognise this TON wallet type yet', 422);
  return hit;
}

export interface TonPlan { kind: 'ton'; from: string; pk: string; version: 'v4r2' | 'v5r1'; to: string; amount: string; memo: string | null; seqno: number; validUntil: number; init: boolean; hashes: string[] }

export async function transferBody(c: any, a: { seqno: number; to: string; amount: bigint; memo: string | null; validUntil: number }, signer: (m: Cell) => Promise<Buffer>): Promise<Cell> {
  const timeout = a.validUntil - Math.floor(Date.now() / 1000);
  const msg = internal({ to: Address.parse(a.to), value: a.amount, bounce: false, body: a.memo ?? undefined });
  return c.createTransfer({ seqno: a.seqno, messages: [msg], sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS, timeout, signer });
}

export async function planTon(a: { from: string; to: string; amount: bigint; publicKey?: string; memo?: string }): Promise<TonPlan> {
  const pub = parsePub(a.publicKey, 32);
  const { v, c } = tonContractFor(pub, a.from);
  bound(true);
  if (!isTonAddress(a.to)) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid TON address', 422);
  const info = await jfetch<{ result: { balance: string; account_state: string; seqno?: number } }>(`${API}/getWalletInformation?address=${encodeURIComponent(a.from)}`, undefined, 'TON');
  const bal = BigInt(info.result.balance);
  if (bal < a.amount + 50_000_000n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (about 0.05 TON is kept for the network fee)', 409);
  const seqno = info.result.seqno ?? 0;
  const validUntil = Math.floor(Date.now() / 1000) + 300;
  let digest = '';
  await transferBody(c, { seqno, to: a.to, amount: a.amount, memo: a.memo ?? null, validUntil }, async (m) => { digest = toHex(m.hash()); return Buffer.alloc(64); });
  return { kind: 'ton', from: a.from, pk: toHex(pub), version: v, to: a.to, amount: a.amount.toString(), memo: a.memo ?? null, seqno, validUntil, init: info.result.account_state !== 'active', hashes: [digest] };
}
export async function submitTon(plan: TonPlan, sigHex: string): Promise<string> {
  const { c } = tonContractFor(fromHex(plan.pk), plan.from);
  const sig = Buffer.from(fromHex(sigHex).subarray(0, 64));
  let seen = '';
  const body = await transferBody(c, { seqno: plan.seqno, to: plan.to, amount: BigInt(plan.amount), memo: plan.memo, validUntil: plan.validUntil }, async (m) => { seen = toHex(m.hash()); return sig; });
  if (seen !== plan.hashes[0]) throw new ZyvaError('TX_MISMATCH', 'This transfer changed after it was prepared. Please try again.', 409);
  const msg = beginCell().store(storeMessage(external({ to: c.address, init: plan.init ? c.init : undefined, body }))).endCell();
  await jfetch(`${API}/sendBoc`, { method: 'POST', body: JSON.stringify({ boc: msg.toBoc().toString('base64') }) }, 'TON');
  return toHex(msg.hash());
}
export async function tonStatus(msgHash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  const r = await jfetch<{ transactions?: { description?: { aborted?: boolean } }[] }>(`https://toncenter.com/api/v3/transactionsByMessage?msg_hash=${msgHash}&direction=in&limit=1`, undefined, 'TON').catch(() => null);
  const t = r?.transactions?.[0];
  if (!t) return 'pending';
  return t.description?.aborted ? 'failed' : 'confirmed';
}
export async function tonBalance(addr: string): Promise<bigint> {
  return BigInt((await jfetch<{ result: string }>(`${API}/getAddressBalance?address=${encodeURIComponent(addr)}`, undefined, 'TON')).result);
}
