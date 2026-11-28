import { encode } from '@msgpack/msgpack';
import { keccak256, hexToBytes, bytesToHex, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

/**
 * Hyperliquid wire format and signing, ported from the official hyperliquid-python-sdk (utils/signing.py).
 * Two kinds of signed action:
 *  - L1 actions (orders, cancels, leverage): msgpack the action, hash it, and sign a "phantom agent" with the agent key.
 *  - User-signed actions (approve agent, approve builder fee, withdraw): EIP-712 typed data signed by the user's own wallet.
 * tests/perps-wire.test.ts proves the output is byte-identical to the Python SDK.
 */
export const ZERO = '0x0000000000000000000000000000000000000000' as const;
export const USER_SIG_CHAIN_ID = '0x66eee';   // what the SDK uses; "can be any chain", the hyperliquidChain field picks the network

export interface Sig { r: Hex; s: Hex; v: number }

/** Decimal string with no exponent and no trailing zeros, exactly like the SDK's float_to_wire. */
export function floatToWire(x: number): string {
  const rounded = x.toFixed(8);
  if (Math.abs(Number(rounded) - x) >= 1e-12) throw new Error(`float_to_wire causes rounding: ${x}`);
  if (rounded === '-0.00000000') return '0';
  let s = rounded.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '' || s === '-') s = '0';
  return s;
}

/** Perp price: at most 5 significant figures and at most (6 - szDecimals) decimals. Same rule as the SDK's slippage price. */
export function roundPx(px: number, szDecimals: number): number {
  const sig = Number(px.toPrecision(5));
  const d = Math.max(0, 6 - szDecimals);
  return Number(sig.toFixed(d));
}
/** Size rounded DOWN to the coin's lot size, so we never ask for more than the user has. */
export function roundSz(sz: number, szDecimals: number): number {
  const f = 10 ** szDecimals;
  return Math.floor(sz * f + 1e-9) / f;
}

export type OrderType = { limit: { tif: 'Alo' | 'Ioc' | 'Gtc' } } | { trigger: { isMarket: boolean; triggerPx: number; tpsl: 'tp' | 'sl' } };
export interface OrderReq { asset: number; isBuy: boolean; px: number; sz: number; reduceOnly: boolean; type: OrderType }

export function orderWire(o: OrderReq) {
  const t = 'limit' in o.type
    ? { limit: o.type.limit }
    : { trigger: { isMarket: o.type.trigger.isMarket, triggerPx: floatToWire(o.type.trigger.triggerPx), tpsl: o.type.trigger.tpsl } };
  // key order matters: it is hashed
  return { a: o.asset, b: o.isBuy, p: floatToWire(o.px), s: floatToWire(o.sz), r: o.reduceOnly, t };
}

export function orderAction(orders: OrderReq[], builder?: { address: string; fee: number }, grouping: 'na' | 'normalTpsl' | 'positionTpsl' = 'na') {
  const a: Record<string, unknown> = { type: 'order', orders: orders.map(orderWire), grouping };
  if (builder) a.builder = { b: builder.address.toLowerCase(), f: builder.fee };
  return a;
}
export const cancelAction = (cancels: { asset: number; oid: number }[]) => ({ type: 'cancel', cancels: cancels.map((c) => ({ a: c.asset, o: c.oid })) });
export const leverageAction = (asset: number, isCross: boolean, leverage: number) => ({ type: 'updateLeverage', asset, isCross, leverage });

function u64(n: number | bigint): Uint8Array {
  const out = new Uint8Array(8); new DataView(out.buffer).setBigUint64(0, BigInt(n)); return out;
}
export function actionHash(action: unknown, nonce: number, vault?: string | null, expiresAfter?: number | null): Hex {
  const parts: Uint8Array[] = [encode(action), u64(nonce)];
  if (!vault) parts.push(Uint8Array.of(0)); else parts.push(Uint8Array.of(1), hexToBytes(vault as Hex));
  if (expiresAfter != null) parts.push(Uint8Array.of(0), u64(expiresAfter));
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return keccak256(all);
}

function split(sig: Hex): Sig { return { r: ('0x' + sig.slice(2, 66)) as Hex, s: ('0x' + sig.slice(66, 130)) as Hex, v: parseInt(sig.slice(130, 132), 16) }; }

/** Sign an L1 action with an agent (or any) private key. */
export async function signL1(privateKey: Hex, action: unknown, nonce: number, isMainnet: boolean, vault?: string | null): Promise<Sig> {
  const connectionId = actionHash(action, nonce, vault ?? null, null);
  const account = privateKeyToAccount(privateKey);
  const sig = await account.signTypedData({
    domain: { name: 'Exchange', version: '1', chainId: 1337, verifyingContract: ZERO },
    types: { Agent: [{ name: 'source', type: 'string' }, { name: 'connectionId', type: 'bytes32' }] },
    primaryType: 'Agent',
    message: { source: isMainnet ? 'a' : 'b', connectionId },
  });
  return split(sig);
}

/* ───── user-signed actions: we build the typed data, the user's wallet signs it, we relay it ───── */
export const USER_TYPES = {
  approveAgent: { primary: 'HyperliquidTransaction:ApproveAgent', fields: [['hyperliquidChain', 'string'], ['agentAddress', 'address'], ['agentName', 'string'], ['nonce', 'uint64']] },
  approveBuilderFee: { primary: 'HyperliquidTransaction:ApproveBuilderFee', fields: [['hyperliquidChain', 'string'], ['maxFeeRate', 'string'], ['builder', 'address'], ['nonce', 'uint64']] },
  withdraw3: { primary: 'HyperliquidTransaction:Withdraw', fields: [['hyperliquidChain', 'string'], ['destination', 'string'], ['amount', 'string'], ['time', 'uint64']] },
} as const;
export type UserActionType = keyof typeof USER_TYPES;

/** The action JSON we will POST, with the fields the signature covers. */
export function userAction(type: UserActionType, isMainnet: boolean, fields: Record<string, unknown>) {
  return { type, signatureChainId: USER_SIG_CHAIN_ID, hyperliquidChain: isMainnet ? 'Mainnet' : 'Testnet', ...fields } as Record<string, any>;
}
/** EIP-712 payload for the user's wallet (Privy `signTypedData` takes exactly this shape). */
export function userTypedData(type: UserActionType, action: Record<string, any>) {
  const spec = USER_TYPES[type];
  const message: Record<string, unknown> = {};
  for (const [k, t] of spec.fields) message[k] = t === 'uint64' ? Number(action[k]) : action[k];
  return {
    domain: { name: 'HyperliquidSignTransaction', version: '1', chainId: parseInt(action.signatureChainId, 16), verifyingContract: ZERO },
    types: { [spec.primary]: spec.fields.map(([name, type]) => ({ name, type })) },
    primaryType: spec.primary,
    message,
  };
}
/** Server-side signing of a user-signed action with a raw key: only used by tests (real users sign with their own wallet). */
export async function signUserAction(privateKey: Hex, type: UserActionType, action: Record<string, any>): Promise<Sig> {
  const td = userTypedData(type, action);
  return split(await privateKeyToAccount(privateKey).signTypedData(td as any));
}
export const sigFromHex = split;
export const hexOf = bytesToHex;
