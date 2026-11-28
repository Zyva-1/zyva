import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { NextResponse } from 'next/server';
import { explorerFor } from '@/lib/chains/explorers';

interface Row { kind: string; at: string; asset: string; amount: string; usd: string | null; status: string; tx_hash: string | null; detail: string | null; chain: string; ref: string }

/** Unified history: deposits, withdrawals, trades (with fees). Cursor = ISO timestamp of last row. CSV export via ?format=csv */
export const GET = route({}, async ({ req, user }) => {
  const cursor = req.nextUrl.searchParams.get('cursor');
  const csv = req.nextUrl.searchParams.get('format') === 'csv';
  const limit = csv ? 5000 : 50;
  const rows = await query<Row>(
    `SELECT * FROM (
        SELECT 'deposit' AS kind, d.created_at AS at, d.asset, d.amount::text AS amount, NULL::text AS usd,
               d.status, d.tx_hash, CASE WHEN d.supported THEN NULL ELSE 'Unsupported asset' END AS detail, 'solana' AS chain, 'deposit:' || d.id::text AS ref
          FROM deposits d WHERE d.user_id=$1
        UNION ALL
        SELECT 'deposit', cd.detected_at, cd.asset, cd.amount::text, cd.usd_value::text, 'completed', NULL, 'Received on ' || cd.chain_id, cd.chain_id, 'cdeposit:' || cd.id::text
          FROM chain_deposits cd WHERE cd.user_id=$1
        UNION ALL
        SELECT 'withdrawal', w.created_at, w.asset, w.amount::text, w.usd_value::text, w.status, w.tx_hash, w.to_address, CASE WHEN w.tx_request->>'bridge'='true' THEN 'solana' ELSE w.chain_id END, 'withdrawal:' || w.id::text
          FROM withdrawals w WHERE w.user_id=$1
        UNION ALL
        SELECT 'swap', s.created_at, s.from_symbol || ' → ' || s.to_symbol, s.from_amount::text, s.usd_value::text, s.status, s.tx_hash,
               'fee ' || s.fee_usd::text || ' USD' || CASE WHEN s.from_chain <> s.to_chain THEN ', ' || s.from_chain || ' → ' || s.to_chain ELSE '' END, s.from_chain, 'swap:' || s.id::text
          FROM swaps s WHERE s.user_id=$1 AND s.tx_hash IS NOT NULL
        UNION ALL
        SELECT f.side, f.block_time, t.symbol, f.token_qty::text, f.gross_usd::text, 'confirmed', o.tx_hash,
               'fee ' || f.fee_usd::text || ' USD (' || f.fee_rate_bps || ' bps, ' || f.fee_tier || '), network ' || f.gas_usd::text || ' USD', 'solana', 'order:' || o.id::text
          FROM fills f JOIN orders o ON o.id=f.order_id JOIN tokens t ON t.id=f.token_id WHERE f.user_id=$1
     ) h
     WHERE ($2::timestamptz IS NULL OR h.at < $2::timestamptz)
     ORDER BY h.at DESC LIMIT ${limit}`, [user.id, cursor]);

  if (csv) {
    const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const head = 'type,time_utc,asset,amount_base_units,usd,status,tx,details';
    const body = rows.map((r) => [r.kind, new Date(r.at).toISOString(), r.asset, r.amount, r.usd, r.status, r.tx_hash, r.detail].map(esc).join(','));
    return new NextResponse([head, ...body].join('\n'), {
      headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="zyva-history.csv"' },
    });
  }
  const items = rows.map((r) => ({ ...r, explorer: r.tx_hash ? explorerFor(r.chain, r.tx_hash) : null }));
  return json({ items, nextCursor: rows.length === limit ? new Date(rows[rows.length - 1].at).toISOString() : null });
});
