import { ZyvaError } from '@/types';

/**
 * Swaps between Bitcoin, Litecoin, Dogecoin, XRP, Tron and the Ethereum-style networks, routed by THORChain.
 * How it works: the user sends the coin they are selling to a THORChain "vault" address with a short note (memo) saying what to buy and where to
 * deliver it. THORChain then pays out the other coin to the user's own Zyva wallet on the other network. Zyva never holds the money.
 *
 * Safety: the vault address is read from TWO independent THORChain nodes and must be identical on both, the swap must not be paused,
 * and the note must name the user's own receiving address. If any check fails nothing is offered.
 */
const NODE_A = 'https://thornode.ninerealms.com';
const NODE_B = 'https://thornode.thorchain.network';
const MIDGARD = 'https://midgard.ninerealms.com';

export interface ThorAsset { chain: string; code: string; asset: string; symbol: string; decimals: number; native: boolean }
/** Coins that can be SOLD (sent from the user's wallet to a vault). */
export const THOR_SOURCES: ThorAsset[] = [
  { chain: 'bitcoin', code: 'BTC', asset: 'BTC.BTC', symbol: 'BTC', decimals: 8, native: true },
  { chain: 'litecoin', code: 'LTC', asset: 'LTC.LTC', symbol: 'LTC', decimals: 8, native: true },
  { chain: 'dogecoin', code: 'DOGE', asset: 'DOGE.DOGE', symbol: 'DOGE', decimals: 8, native: true },
  { chain: 'xrp', code: 'XRP', asset: 'XRP.XRP', symbol: 'XRP', decimals: 6, native: true },
  { chain: 'tron', code: 'TRON', asset: 'TRON.TRX', symbol: 'TRX', decimals: 6, native: true },
];
/** Coins that can be BOUGHT (paid out to the user's own wallet). */
export const THOR_DESTINATIONS: ThorAsset[] = [
  ...THOR_SOURCES,
  { chain: 'ethereum', code: 'ETH', asset: 'ETH.ETH', symbol: 'ETH', decimals: 18, native: true },
  { chain: 'ethereum', code: 'ETH', asset: 'ETH.USDC-0XA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48', symbol: 'USDC', decimals: 6, native: false },
  { chain: 'ethereum', code: 'ETH', asset: 'ETH.USDT-0XDAC17F958D2EE523A2206206994597C13D831EC7', symbol: 'USDT', decimals: 6, native: false },
  { chain: 'avalanche', code: 'AVAX', asset: 'AVAX.AVAX', symbol: 'AVAX', decimals: 18, native: true },
  { chain: 'bsc', code: 'BSC', asset: 'BSC.BNB', symbol: 'BNB', decimals: 18, native: true },
  { chain: 'base', code: 'BASE', asset: 'BASE.ETH', symbol: 'ETH', decimals: 18, native: true },
];
export const thorSource = (chain: string, symbol: string) => THOR_SOURCES.find((a) => a.chain === chain && a.symbol === symbol);
export const thorDest = (chain: string, symbol: string) => THOR_DESTINATIONS.find((a) => a.chain === chain && a.symbol === symbol);

export const thorFeeBps = () => Number(process.env.THOR_FEE_BPS ?? 50);
/** A THORName that Zyva registered; THORChain pays the fee to its owner. Leave empty to charge no fee. */
export const thorAffiliate = () => process.env.THOR_AFFILIATE ?? '';

async function jget<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: { accept: 'application/json', 'x-client-id': 'zyva' }, signal: AbortSignal.timeout(12_000) });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new ZyvaError('NO_ROUTE', j?.message ? String(j.message).slice(0, 220) : `Swap network answered ${r.status}`, r.status === 404 ? 404 : 502);
  return j as T;
}

interface Inbound { chain: string; address: string; halted: boolean; chain_trading_paused?: boolean; global_trading_paused?: boolean; gas_rate?: string }
/** The vault address, only if two independent nodes agree on it and trading is open. */
export async function verifiedInbound(code: string): Promise<{ address: string; gasRate: number }> {
  const [a, b] = await Promise.all([jget<Inbound[]>(`${NODE_A}/thorchain/inbound_addresses`), jget<Inbound[]>(`${NODE_B}/thorchain/inbound_addresses`)]);
  const x = a.find((i) => i.chain === code), y = b.find((i) => i.chain === code);
  if (!x || !y) throw new ZyvaError('NO_ROUTE', `${code} swaps are not available right now`, 503);
  if (x.address !== y.address) throw new ZyvaError('UNSAFE_ROUTE', 'The swap network sources disagree, so the swap was not offered. Try again later.', 503);
  if (x.halted || y.halted || x.chain_trading_paused || y.chain_trading_paused || x.global_trading_paused || y.global_trading_paused) throw new ZyvaError('NO_ROUTE', `${code} swaps are paused by the network`, 503);
  return { address: x.address, gasRate: Number(x.gas_rate ?? 0) };
}

export interface ThorQuote {
  inbound: string; memo: string; expiry: number; expectedOut: number; minOut: number; outSymbol: string; feeUsd: number; slippageBps: number; etaSec: number; warning: string | null;
}

/** The note must buy what the user asked for and deliver it to the user's own address, and be short enough to travel with the payment. */
export function checkMemo(memo: string, destination: string, maxBytes: number | null): void {
  if (!/^(=|SWAP):/i.test(memo)) throw new ZyvaError('UNSAFE_ROUTE', 'The swap note was not in the expected form', 502);
  if (!memo.toLowerCase().includes(destination.toLowerCase())) throw new ZyvaError('UNSAFE_ROUTE', 'The swap note does not deliver to your wallet', 502);
  if (maxBytes && new TextEncoder().encode(memo).length > maxBytes) throw new ZyvaError('NO_ROUTE', 'This swap needs a note that is too long for that network. Try a different coin pair.', 422);
}

/** `amountBase` is in the sold coin's own smallest units (sats, drops, sun). THORChain counts everything in 1e8 units. */
export async function thorQuote(a: { from: ThorAsset; to: ThorAsset; amountBase: bigint; destination: string; usdIn: number }): Promise<ThorQuote> {
  const in1e8 = a.from.decimals >= 8 ? a.amountBase / 10n ** BigInt(a.from.decimals - 8) : a.amountBase * 10n ** BigInt(8 - a.from.decimals);
  const p = new URLSearchParams({ from_asset: a.from.asset, to_asset: a.to.asset, amount: in1e8.toString(), destination: a.destination, tolerance_bps: '300' });
  const fee = thorAffiliate();
  if (fee) { p.set('affiliate', fee); p.set('affiliate_bps', String(thorFeeBps())); }
  const [q, vault] = await Promise.all([jget<any>(`${NODE_A}/thorchain/quote/swap?${p}`), verifiedInbound(a.from.code)]);
  if (!q.inbound_address || q.inbound_address !== vault.address) throw new ZyvaError('UNSAFE_ROUTE', 'The swap network sources disagree, so the swap was not offered.', 502);
  if (!q.memo) throw new ZyvaError('NO_ROUTE', 'No route found for that swap', 404);
  checkMemo(q.memo, a.destination, a.from.chain === 'tron' || a.from.chain === 'xrp' ? null : 80);
  const expiry = Number(q.expiry ?? 0);
  if (!expiry || expiry * 1000 < Date.now() + 60_000) throw new ZyvaError('NO_ROUTE', 'That route expired, try again', 409);
  const out = Number(q.expected_amount_out ?? 0) / 1e8;
  const fees = q.fees ?? {};
  const asset = Number(fees.total ?? 0) / 1e8;
  const outPrice = out > 0 ? a.usdIn / out : 0;
  return {
    inbound: vault.address, memo: q.memo, expiry, expectedOut: out, minOut: out * 0.97, outSymbol: a.to.symbol,
    feeUsd: asset * outPrice, slippageBps: Number(fees.slippage_bps ?? 0), etaSec: Number(q.total_swap_seconds ?? q.outbound_delay_seconds ?? 0) + Number(q.inbound_confirmation_seconds ?? 0), warning: q.warning ?? null,
  };
}

/** 'confirmed' once THORChain has paid out, 'failed' if it refunded. */
export async function thorStatus(txHash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  try {
    const j = await jget<{ actions?: { type: string; status: string }[] }>(`${MIDGARD}/v2/actions?txid=${txHash.replace(/^0x/, '')}`);
    const act = j.actions?.[0];
    if (!act) return 'pending';
    if (act.type === 'refund') return 'failed';
    return act.status === 'success' ? 'confirmed' : 'pending';
  } catch { return 'pending'; }
}
