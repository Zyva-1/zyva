import { ZyvaError } from '@/types';
import { toBaseUnits } from '@/lib/units';
import { pricesUsd } from '@/lib/chains/balances';
import { finishOther } from '@/lib/wallet/record';
import { fromHex } from './sig';
import { UTXO_NETS, isUtxoChain, fetchUtxos, feeRate, planSend, assemble, broadcastUtxo, utxoStatus, addressToScript, type UtxoPlan } from './utxo';
import { planSui, submitSui, suiStatus, isSuiAddress, SUI_USDC } from './sui';
import { planAptos, submitAptos, aptosStatus, isAptosAddress } from './aptos';
import { planXrp, submitXrp, xrpStatus, isXrpAddress } from './xrp';
import { planTon, submitTon, tonStatus, isTonAddress } from './ton';
import { planAdaLive, submitAda, adaStatus, isAdaAddress } from './cardano';
import { TRON_TOKENS, planTron, signedTron, broadcastTron, tronStatus, tronBalances, tronBytes, type TronPlan } from './tron';

export interface SendAsset { symbol: string; decimals: number; contract?: string }
export const MEMO_LABEL: Record<string, string> = { xrp: 'Destination tag (optional, needed by most exchanges)', ton: 'Comment / memo (optional, needed by most exchanges)' };
/** What the client must sign: `hashes` are raw digests signed with the wallet's own key. */
export type Plan = { kind: string; hashes: string[] };

interface Adapter {
  assets: SendAsset[];
  /** Privy chain type used for raw-hash signing in the browser. */
  signer: 'bitcoin-segwit' | 'tron' | 'sui' | 'aptos' | 'ton' | 'xrpl' | 'ed25519';
  validate(to: string, from: string): void;
  plan(a: { from: string; to: string; asset: SendAsset; amount: bigint; publicKey?: string; memo?: string }): Promise<Plan>;
  submit(plan: Plan, signatures: string[], publicKey?: string): Promise<string>;
  status(hash: string): Promise<'confirmed' | 'failed' | 'pending'>;
}

const same = (to: string, from: string) => { if (to.trim() === from) throw new ZyvaError('INVALID_ADDRESS', 'Cannot withdraw to your own Zyva wallet', 422); };

const utxoAdapter = (chain: 'bitcoin' | 'litecoin' | 'dogecoin'): Adapter => ({
  assets: [{ symbol: UTXO_NETS[chain].symbol, decimals: 8 }],
  signer: 'bitcoin-segwit',
  validate: (to, from) => { addressToScript(chain, to); same(to, from); },
  async plan({ from, to, amount }) {
    const utxos = await fetchUtxos(chain, from);
    if (!utxos.length) throw new ZyvaError('INSUFFICIENT_BALANCE', 'No confirmed funds to send yet', 409);
    return planSend(chain, from, to, amount, utxos, await feeRate(chain));
  },
  async submit(plan, sigs) { return broadcastUtxo(chain, assemble(plan as UtxoPlan, sigs).hex); },
  status: (h) => utxoStatus(chain, h),
});

const tronAdapter: Adapter = {
  assets: [{ symbol: 'TRX', decimals: 6 }, ...Object.entries(TRON_TOKENS).map(([symbol, t]) => ({ symbol, decimals: t.decimals, contract: t.contract }))],
  signer: 'tron',
  validate: (to, from) => { tronBytes(to); same(to, from); },
  async plan({ from, to, asset, amount }) {
    const b = await tronBalances(from);
    if (asset.contract) {
      if ((b.tokens[asset.symbol] ?? 0n) < amount) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance', 409);
      if (b.trx < 15_000_000n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Sending tokens on Tron needs about 15 TRX in your wallet for the network fee', 409);
    } else if (b.trx < amount + 1_000_000n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (1 TRX is kept for the network fee)', 409);
    return planTron(from, to, amount, asset.contract ? { contract: asset.contract } : undefined);
  },
  async submit(plan, sigs) { return broadcastTron(signedTron(plan as TronPlan, sigs[0])); },
  status: tronStatus,
};

const suiAdapter: Adapter = {
  assets: [{ symbol: 'SUI', decimals: 9, contract: '0x2::sui::SUI' }, { symbol: 'USDC', decimals: 6, contract: SUI_USDC }],
  signer: 'sui',
  validate: (to, from) => { if (!isSuiAddress(to)) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Sui address', 422); same(to.toLowerCase(), from.toLowerCase()); },
  plan: ({ from, to, asset, amount, publicKey }) => planSui({ from, to: to.toLowerCase(), amount, coinType: asset.contract!, publicKey }),
  submit: (plan, sigs) => submitSui(plan as any, sigs[0]),
  status: suiStatus,
};
const aptosAdapter: Adapter = {
  assets: [{ symbol: 'APT', decimals: 8 }],
  signer: 'aptos',
  validate: (to, from) => { if (!isAptosAddress(to)) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Aptos address', 422); same(to.toLowerCase(), from.toLowerCase()); },
  plan: ({ from, to, amount, publicKey }) => planAptos({ from, to, amount, publicKey }),
  submit: (plan, sigs) => submitAptos(plan as any, sigs[0]),
  status: aptosStatus,
};
const xrpAdapter: Adapter = {
  assets: [{ symbol: 'XRP', decimals: 6 }],
  signer: 'xrpl',
  validate: (to, from) => { if (!isXrpAddress(to.trim())) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid XRP address (it starts with r)', 422); same(to, from); },
  plan: ({ from, to, amount, publicKey, memo }) => planXrp({ from, to, amount, publicKey, memo }),
  submit: (plan, sigs) => submitXrp(plan as any, sigs[0]),
  status: xrpStatus,
};
const tonAdapter: Adapter = {
  assets: [{ symbol: 'TON', decimals: 9 }],
  signer: 'ton',
  validate: (to, from) => { if (!isTonAddress(to)) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid TON address', 422); same(to, from); },
  plan: ({ from, to, amount, publicKey, memo }) => planTon({ from, to, amount, publicKey, memo }),
  submit: (plan, sigs) => submitTon(plan as any, sigs[0]),
  status: tonStatus,
};
const cardanoAdapter: Adapter = {
  assets: [{ symbol: 'ADA', decimals: 6 }],
  signer: 'ed25519',
  validate: (to, from) => { if (!isAdaAddress(to)) throw new ZyvaError('INVALID_ADDRESS', 'Not a valid Cardano address (it starts with addr1)', 422); same(to, from); },
  plan: ({ from, to, amount, publicKey }) => planAdaLive({ from, to, amount, publicKey }),
  submit: (plan, sigs) => submitAda(plan as any, sigs[0]),
  status: adaStatus,
};

export const ADAPTERS: Record<string, Adapter> = {
  bitcoin: utxoAdapter('bitcoin'), litecoin: utxoAdapter('litecoin'), dogecoin: utxoAdapter('dogecoin'), tron: tronAdapter,
  sui: suiAdapter, aptos: aptosAdapter, xrp: xrpAdapter, ton: tonAdapter, cardano: cardanoAdapter,
};
export const adapterFor = (chain: string): Adapter => {
  const a = ADAPTERS[chain];
  if (!a) throw new ZyvaError('UNSUPPORTED_CHAIN', `Sending on ${chain} is not available`, 422);
  return a;
};
export const isSendableChain = (c: string) => c in ADAPTERS;
void isUtxoChain;

/** Used by POST /wallet/withdrawals for every non-EVM chain. */
export async function withdrawNonEvm(userId: string, w: { id: string; address: string }, b: { chain: string; asset: string; amount: string; toAddress: string; publicKey?: string; memo?: string }) {
  const ad = adapterFor(b.chain);
  const asset = ad.assets.find((x) => x.symbol === b.asset);
  if (!asset) throw new ZyvaError('UNSUPPORTED_ASSET', `${b.asset} cannot be sent on ${b.chain}`, 422);
  const to = b.toAddress.trim();
  ad.validate(to, w.address);
  const amount = toBaseUnits(b.amount, asset.decimals);
  if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
  const px = (await pricesUsd([asset.symbol]))[asset.symbol] ?? 0;
  const usd = (Number(amount) / 10 ** asset.decimals) * px;
  // Build lazily: a held withdrawal is rebuilt (fresh coins, fresh fee) when it is released.
  const plan = await ad.plan({ from: w.address, to, asset, amount, publicKey: b.publicKey, memo: b.memo });
  return finishOther(userId, w, b, to, amount, usd, asset.decimals, asset.contract ?? null, { ...plan, signer: ad.signer, memo: b.memo, publicKey: b.publicKey });
}

export async function submitSigned(chain: string, plan: Plan, signatures: string[], publicKey?: string): Promise<string> {
  signatures.forEach((s) => fromHex(s));
  return adapterFor(chain).submit(plan, signatures, publicKey);
}
export const sendOptions = (chain: string) => ADAPTERS[chain]?.assets ?? [];
/** A chain whose wallet key is not the chain's own: Litecoin/Dogecoin sign with the Bitcoin key, Cardano with the TON/Sui/Aptos key. */

/** A held or older withdrawal needs fresh coins / a fresh transaction before it is signed. */
export async function replan(row: { chain_id: string; asset: string; amount: string; to_address: string; decimals: number | null; contract: string | null; tx_request?: { memo?: string; publicKey?: string } | null }, from: string) {
  const ad = adapterFor(row.chain_id);
  const asset = ad.assets.find((x) => x.symbol === row.asset);
  if (!asset) throw new ZyvaError('UNSUPPORTED_ASSET', 'Unsupported asset', 422);
  const old = row.tx_request ?? {};
  const plan = await ad.plan({ from, to: row.to_address, asset, amount: BigInt(row.amount), publicKey: old.publicKey, memo: old.memo });
  return { ...plan, signer: ad.signer, memo: old.memo, publicKey: old.publicKey };
}
