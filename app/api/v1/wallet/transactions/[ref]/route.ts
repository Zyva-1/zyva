import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { ZyvaError } from '@/types';
import { explorerFor } from '@/lib/chains/explorers';
import { DEPOSIT_ASSETS } from '@/lib/solana/constants';

/** Display a base-unit integer string as a decimal with up to 8 places, trailing zeros removed. */
function human(base: string | number, decimals: number): string {
  const s = String(base).split('.')[0].replace(/^-/, '');
  if (!/^\d+$/.test(s)) return String(base);
  const n = BigInt(s), d = 10n ** BigInt(decimals);
  const frac = (n % d).toString().padStart(decimals, '0').slice(0, 8).replace(/0+$/, '');
  return `${n / d}${frac ? '.' + frac : ''}`;
}
const solDec = (asset: string) => (DEPOSIT_ASSETS as Record<string, { decimals: number }>)[asset]?.decimals ?? 0;
const usd = (v: unknown) => (v == null ? null : `$${Number(v).toFixed(Number(v) !== 0 && Math.abs(Number(v)) < 0.01 ? 4 : 2)}`);
const statusOf = (s: string) => (['confirmed', 'completed', 'finalized'].includes(s) ? { label: 'Completed', tone: 'ok' }
  : ['failed', 'cancelled', 'rejected', 'expired'].includes(s) ? { label: s[0].toUpperCase() + s.slice(1), tone: 'bad' }
  : { label: s === 'held' ? 'On hold (24h security delay)' : 'Processing', tone: 'wait' });

type Row = { k: string; v: string; copy?: boolean };

/** One transaction, in a form the details page can show like an exchange receipt. ref = "order:<id>" | "withdrawal:<id>" | "swap:<id>" | "deposit:<id>" | "cdeposit:<id>" */
export const GET = route<{ ref: string }>({}, async ({ user, params }) => {
  const [kind, id] = decodeURIComponent(params.ref).split(':');
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
  const time = (d: unknown) => new Date(String(d)).toLocaleString();

  if (kind === 'order') {
    const r = await one<any>(
      `SELECT o.id, o.status, o.side, o.tx_hash, o.error_detail, o.created_at, f.token_qty, f.price_usd, f.gross_usd, f.fee_usd, f.fee_rate_bps, f.fee_tier,
              f.gas_usd, f.block_time, t.symbol, t.decimals
         FROM orders o LEFT JOIN fills f ON f.order_id=o.id LEFT JOIN tokens t ON t.id=f.token_id WHERE o.id=$1 AND o.user_id=$2`, [id, user.id]);
    if (!r) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
    const st = statusOf(r.status);
    const buy = r.side === 'buy';
    const rows: Row[] = [
      { k: 'Type', v: buy ? 'Buy' : 'Sell' },
      ...(r.price_usd ? [{ k: 'Price', v: `$${Number(r.price_usd).toPrecision(5)}` }] : []),
      ...(r.gross_usd ? [{ k: 'Value', v: usd(r.gross_usd)! }] : []),
      ...(r.fee_usd != null ? [{ k: 'Zyva fee', v: `${usd(r.fee_usd)} (${(r.fee_rate_bps / 100).toFixed(2)}%, ${r.fee_tier})` }] : []),
      ...(r.gas_usd != null ? [{ k: 'Network fee', v: usd(r.gas_usd)! }] : []),
      { k: 'Account', v: 'Zyva wallet' },
      { k: 'Chain Type', v: 'Solana' },
      { k: 'Time', v: time(r.block_time ?? r.created_at) },
      { k: 'Order ID', v: r.id, copy: true },
      ...(r.tx_hash ? [{ k: 'Transaction Hash', v: r.tx_hash, copy: true }] : []),
      ...(r.error_detail ? [{ k: 'Reason', v: String(r.error_detail).slice(0, 200) }] : []),
    ];
    return json({
      title: `${buy ? 'Bought' : 'Sold'} ${r.symbol ?? ''}`.trim(),
      quantity: r.token_qty ? `${buy ? '+' : '-'}${human(r.token_qty, r.decimals ?? 0)}` : '—', symbol: r.symbol ?? '',
      status: st.label, tone: st.tone, rows, explorer: r.tx_hash ? explorerFor('solana', r.tx_hash) : null,
    });
  }

  if (kind === 'withdrawal') {
    const r = await one<any>('SELECT * FROM withdrawals WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!r) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
    const st = statusOf(r.status);
    const sym = r.contract ? 'token' : r.asset;
    const rows: Row[] = [
      { k: 'Withdrawal Account', v: 'Zyva wallet' },
      ...(r.usd_value && Number(r.usd_value) > 0 ? [{ k: 'Value', v: usd(r.usd_value)! }] : []),
      { k: 'Chain Type', v: (r.tx_request?.bridge ? 'SOLANA → ' : '') + String(r.chain_id ?? 'solana').toUpperCase() },
      { k: 'Time', v: time(r.created_at) },
      ...(r.release_at && r.status === 'held' ? [{ k: 'Available at', v: time(r.release_at) }] : []),
      { k: 'Withdrawal Address', v: r.to_address, copy: true },
      ...(r.tx_hash ? [{ k: 'Transaction Hash', v: r.tx_hash, copy: true }] : []),
    ];
    return json({ title: 'Withdrawal', quantity: human(r.amount, r.decimals ?? solDec(r.asset)), symbol: sym, status: st.label, tone: st.tone, rows,
      explorer: r.tx_hash ? explorerFor(r.tx_request?.bridge ? 'solana' : (r.chain_id ?? 'solana'), r.tx_hash) : null });
  }

  if (kind === 'deposit') {
    const r = await one<any>('SELECT * FROM deposits WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!r) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
    const st = statusOf(r.status);
    const rows: Row[] = [
      { k: 'Deposit Account', v: 'Zyva wallet' }, { k: 'Chain Type', v: 'SOLANA' }, { k: 'Time', v: time(r.completed_at ?? r.created_at) },
      { k: 'Transaction Hash', v: r.tx_hash, copy: true },
    ];
    return json({ title: 'Deposit', quantity: human(r.amount, solDec(r.asset)), symbol: r.asset, status: st.label, tone: st.tone, rows, explorer: explorerFor('solana', r.tx_hash) });
  }

  if (kind === 'cdeposit') {
    const r = await one<any>('SELECT * FROM chain_deposits WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!r) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
    const rows: Row[] = [
      { k: 'Deposit Account', v: 'Zyva wallet' },
      ...(r.usd_value ? [{ k: 'Value', v: usd(r.usd_value)! }] : []),
      { k: 'Chain Type', v: String(r.chain_id).toUpperCase() }, { k: 'Time', v: time(r.detected_at) },
    ];
    return json({ title: 'Deposit', quantity: String(Number(r.amount)), symbol: r.asset, status: 'Completed', tone: 'ok', rows, explorer: null });
  }

  if (kind === 'swap') {
    const r = await one<any>('SELECT * FROM swaps WHERE id=$1 AND user_id=$2', [id, user.id]);
    if (!r) throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
    const st = statusOf(r.status);
    const rows: Row[] = [
      { k: 'Swap', v: `${r.from_symbol} → ${r.to_symbol}` },
      ...(Number(r.usd_value) > 0 ? [{ k: 'Value', v: usd(r.usd_value)! }] : []),
      { k: 'Zyva fee', v: usd(r.fee_usd)! },
      { k: 'Route', v: r.from_chain === r.to_chain ? String(r.from_chain).toUpperCase() : `${String(r.from_chain).toUpperCase()} → ${String(r.to_chain).toUpperCase()}` },
      { k: 'Time', v: time(r.created_at) },
      ...(r.tx_hash ? [{ k: 'Transaction Hash', v: r.tx_hash, copy: true }] : []),
    ];
    return json({ title: 'Swap', quantity: `${r.from_symbol} → ${r.to_symbol}`, symbol: '', status: st.label, tone: st.tone, rows,
      explorer: r.tx_hash ? explorerFor(r.from_chain, r.tx_hash) : null });
  }
  throw new ZyvaError('NOT_FOUND', 'Transaction not found', 404);
});
