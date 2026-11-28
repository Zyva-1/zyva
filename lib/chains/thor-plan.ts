import { ZyvaError } from '@/types';
import { fetchUtxos, feeRate, planSend } from '@/lib/chains/send/utxo';
import { planXrp } from '@/lib/chains/send/xrp';
import { planTron, tronBalances } from '@/lib/chains/send/tron';
import { isUtxoChain } from '@/lib/chains/send/utxo';
import type { ThorAsset } from '@/lib/chains/thor';

/** Builds the payment to the THORChain vault (with the swap note) for the coin being sold. The user's wallet signs it like any other send. */
export async function planThorPayment(src: ThorAsset, a: { from: string; vault: string; amount: bigint; memo: string; publicKey?: string; gasRate?: number }) {
  if (isUtxoChain(src.chain)) {
    const utxos = await fetchUtxos(src.chain, a.from);
    if (!utxos.length) throw new ZyvaError('INSUFFICIENT_BALANCE', 'No confirmed funds to swap yet', 409);
    const rate = Math.max(await feeRate(src.chain), a.gasRate ?? 0);
    return planSend(src.chain, a.from, a.vault, a.amount, utxos, rate, false, a.memo);
  }
  if (src.chain === 'xrp') return planXrp({ from: a.from, to: a.vault, amount: a.amount, publicKey: a.publicKey, note: a.memo });
  if (src.chain === 'tron') {
    const b = await tronBalances(a.from);
    if (b.trx < a.amount + 1_000_000n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (1 TRX is kept for the network fee)', 409);
    return planTron(a.from, a.vault, a.amount, undefined, a.memo);
  }
  throw new ZyvaError('UNSUPPORTED_CHAIN', 'Swaps from that coin are not available', 422);
}
