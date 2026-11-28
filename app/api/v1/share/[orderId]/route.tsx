import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getUser } from '@/lib/api/http';
import { one } from '@/lib/db';

const LOGO = `data:image/png;base64,${readFileSync(path.join(process.cwd(), 'public', 'logo.png')).toString('base64')}`;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PnL share card (1200x630 PNG) for the owner's own closed trade. Shows handle, token, PnL% and USD. Never shows wallet. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ orderId: string }> }) {
  const user = await getUser(req);
  if (!user) return new Response('unauthorized', { status: 401 });
  const { orderId } = await ctx.params;
  const r = await one<any>(
    `SELECT t.symbol, f.side, f.gross_usd, fi.pnl_usd, u.handle
       FROM fills f JOIN tokens t ON t.id=f.token_id JOIN users u ON u.id=f.user_id LEFT JOIN feed_items fi ON fi.fill_id=f.id
      WHERE f.order_id=$1 AND f.user_id=$2`, [orderId, user.id]);
  if (!r) return new Response('not found', { status: 404 });
  const pnl = r.pnl_usd == null ? null : Number(r.pnl_usd);
  const cost = pnl == null ? null : Number(r.gross_usd) - pnl;
  const pct = pnl != null && cost && cost > 0 ? (pnl / cost) * 100 : null;
  const up = (pnl ?? 0) >= 0;
  const color = pnl == null ? '#a1a1aa' : up ? '#22c55e' : '#ef4444';
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 64, background: 'linear-gradient(135deg,#172144,#04061a 55%,#00020b)', color: 'white', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex' }}><img src={LOGO} height={72} alt="Zyva" /></div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 40, color: '#a1a1aa' }}>@{r.handle} · {r.side === 'buy' ? 'Bought' : 'Sold'} {r.symbol}</div>
          <div style={{ display: 'flex', fontSize: 150, fontWeight: 800, color }}>{pct == null ? `$${Number(r.gross_usd).toFixed(2)}` : `${up ? '+' : ''}${pct.toFixed(1)}%`}</div>
          {pnl != null && <div style={{ display: 'flex', fontSize: 52, color }}>{up ? '+' : '-'}${Math.abs(pnl).toFixed(2)} realized</div>}
        </div>
        <div style={{ display: 'flex', fontSize: 24, color: '#71717a' }}>Not financial advice. Past performance does not guarantee future results.</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
