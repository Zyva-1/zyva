import { blake2b } from '@noble/hashes/blake2b';
import { Transaction } from '@mysten/sui/transactions';
import { SuiGraphQLClient } from '@mysten/sui/graphql';
import { ZyvaError } from '@/types';
import { concat, fromHex, toHex } from './sig';
import { bound, parsePub } from './ed';

export const SUI_USDC = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
const SUI_TYPE = '0x2::sui::SUI';
const GAS_BUDGET = 5_000_000n;
const client = () => new SuiGraphQLClient({ url: 'https://graphql.mainnet.sui.io/graphql', network: 'mainnet' });

export const suiAddressFromPub = (pub: Uint8Array) => '0x' + toHex(blake2b(concat(Uint8Array.of(0), pub), { dkLen: 32 }));
export const isSuiAddress = (a: string) => /^0x[0-9a-fA-F]{64}$/.test(a);
export const suiDigest = (txBytes: Uint8Array) => blake2b(concat(Uint8Array.of(0, 0, 0), txBytes), { dkLen: 32 });
export const suiSignature = (sig64: Uint8Array, pub: Uint8Array) => Buffer.from(concat(Uint8Array.of(0), sig64, pub)).toString('base64');

export interface SuiPlan { kind: 'sui'; from: string; pk: string; txBytes: string; hashes: string[] }

export async function planSui(a: { from: string; to: string; amount: bigint; coinType: string; publicKey?: string }): Promise<SuiPlan> {
  const pub = parsePub(a.publicKey, 32);
  bound(suiAddressFromPub(pub) === a.from.toLowerCase());
  const c = client();
  const gasCoins = (await c.core.listCoins({ owner: a.from, coinType: SUI_TYPE, limit: 50 })).objects;
  const gasBal = gasCoins.reduce((n, x) => n + BigInt(x.balance), 0n);
  const isSui = a.coinType === SUI_TYPE;
  if (!gasCoins.length) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You need some SUI to pay the network fee', 409);
  const tx = new Transaction();
  tx.setSender(a.from); tx.setGasOwner(a.from);
  tx.setGasPrice(BigInt((await c.core.getReferenceGasPrice()).referenceGasPrice));
  tx.setGasBudget(GAS_BUDGET);
  if (isSui) {
    if (gasBal < a.amount + GAS_BUDGET) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (a little SUI is kept for the network fee)', 409);
    tx.setGasPayment(gasCoins.slice(0, 250).map((x) => ({ objectId: x.objectId, version: x.version, digest: x.digest })));
    const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(a.amount)]);
    tx.transferObjects([coin], tx.pure.address(a.to));
  } else {
    if (gasBal < GAS_BUDGET) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You need some SUI to pay the network fee', 409);
    const coins = (await c.core.listCoins({ owner: a.from, coinType: a.coinType, limit: 50 })).objects;
    if (coins.reduce((n, x) => n + BigInt(x.balance), 0n) < a.amount) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance', 409);
    tx.setGasPayment([{ objectId: gasCoins[0].objectId, version: gasCoins[0].version, digest: gasCoins[0].digest }]);
    const refs = coins.map((x) => tx.objectRef({ objectId: x.objectId, version: x.version, digest: x.digest }));
    if (refs.length > 1) tx.mergeCoins(refs[0], refs.slice(1));
    const [part] = tx.splitCoins(refs[0], [tx.pure.u64(a.amount)]);
    tx.transferObjects([part], tx.pure.address(a.to));
  }
  const bytes = await tx.build();
  return { kind: 'sui', from: a.from, pk: toHex(pub), txBytes: Buffer.from(bytes).toString('base64'), hashes: [toHex(suiDigest(bytes))] };
}
export async function submitSui(plan: SuiPlan, sigHex: string): Promise<string> {
  const bytes = Uint8Array.from(Buffer.from(plan.txBytes, 'base64'));
  const sig = fromHex(sigHex).subarray(0, 64);
  if (sig.length !== 64) throw new ZyvaError('INVALID_SIGNATURE', 'Unexpected signature length', 422);
  const res: any = await client().core.executeTransaction({ transaction: bytes, signatures: [suiSignature(sig, fromHex(plan.pk))] });
  const t = res.Transaction ?? res.FailedTransaction;
  if (!t?.digest) throw new ZyvaError('BROADCAST_FAILED', 'Sui did not accept the transaction', 502);
  if (res.FailedTransaction) throw new ZyvaError('BROADCAST_FAILED', 'Sui rejected the transaction', 502);
  return t.digest as string;
}
export async function suiStatus(digest: string): Promise<'confirmed' | 'failed' | 'pending'> {
  try {
    const r: any = await client().core.getTransaction({ digest });
    if (r.FailedTransaction) return 'failed';
    const t = r.Transaction; if (!t) return 'pending';
    const ok = t.status?.success ?? t.effects?.status?.success ?? true;
    return ok ? 'confirmed' : 'failed';
  } catch { return 'pending'; }
}
