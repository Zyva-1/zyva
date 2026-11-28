'use client';
import { useToasts } from '@/lib/client/toast';
/**
 * DEMO MODE (NEXT_PUBLIC_DEMO=1): runs the whole UI with sample data. No Privy, database, Redis or RPC needed.
 * Nothing here ships in a production build unless that env var is set. All numbers are fictional.
 */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';

const M = {
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  POPCAT: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  MEW: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5', PNUT: '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump',
};
interface T { major?: boolean; mint: string; symbol: string; name: string; price: number; h1: number; h24: number; liq: number; vol: number; mc: number; risk: string; reasons: string[]; dex: string; dec: number }
const TOKENS: T[] = [
  { mint: M.WIF, symbol: 'WIF', name: 'dogwifhat', price: 2.314, h1: 3.2, h24: 18.4, liq: 24_100_000, vol: 182_000_000, mc: 2_310_000_000, risk: 'low', reasons: [], dex: 'Raydium', dec: 6 },
  { mint: M.BONK, symbol: 'BONK', name: 'Bonk', price: 0.00002871, h1: -1.4, h24: 7.9, liq: 18_900_000, vol: 96_000_000, mc: 1_890_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 5 },
  { mint: M.POPCAT, symbol: 'POPCAT', name: 'Popcat', price: 1.082, h1: 6.8, h24: 41.2, liq: 9_300_000, vol: 71_000_000, mc: 1_060_000_000, risk: 'medium', reasons: ['Top 10 holders own 38% of supply'], dex: 'Raydium', dec: 9 },
  { mint: M.JUP, symbol: 'JUP', name: 'Jupiter', price: 0.9124, h1: 0.4, h24: -2.1, liq: 31_000_000, vol: 54_000_000, mc: 1_230_000_000, risk: 'low', reasons: [], dex: 'Meteora', dec: 6 },
  { mint: M.MEW, symbol: 'MEW', name: 'cat in a dogs world', price: 0.00412, h1: -4.9, h24: -11.3, liq: 4_100_000, vol: 22_000_000, mc: 366_000_000, risk: 'medium', reasons: ['Liquidity under $5M'], dex: 'Raydium', dec: 5 },
  { mint: M.PNUT, symbol: 'PNUT', name: 'Peanut the Squirrel', price: 0.2038, h1: 12.6, h24: 63.5, liq: 2_400_000, vol: 38_000_000, mc: 203_000_000, risk: 'high', reasons: ['Mint authority not revoked', 'Created less than 30 days ago'], dex: 'Pump.fun', dec: 6 },
  { major: true, mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Solana', price: 168.4, h1: 0.6, h24: 3.4, liq: 900_000_000, vol: 3_200_000_000, mc: 80_000_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 9 },
  { major: true, mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', symbol: 'BTC', name: 'Bitcoin', price: 96420, h1: 0.2, h24: 1.8, liq: 120_000_000, vol: 410_000_000, mc: 1_900_000_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 8 },
  { major: true, mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', symbol: 'ETH', name: 'Ethereum', price: 3480, h1: -0.3, h24: 2.2, liq: 95_000_000, vol: 260_000_000, mc: 420_000_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 8 },
  { major: true, mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', price: 1, h1: 0, h24: 0.01, liq: 700_000_000, vol: 1_900_000_000, mc: 60_000_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 6 },
  { major: true, mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether', price: 1, h1: 0, h24: -0.02, liq: 400_000_000, vol: 1_100_000_000, mc: 120_000_000_000, risk: 'low', reasons: [], dex: 'Orca', dec: 6 },
];
const tok = (m: string) => TOKENS.find((t) => t.mint === m) ?? TOKENS[0];
const SOL = 168.4;

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
function candles(m: string, tf: string) {
  const t = tok(m); const r = rng([...m].reduce((a, c) => a + c.charCodeAt(0), 0));
  const step = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 }[tf] ?? 300;
  const now = Math.floor(Date.now() / 1000 / step) * step; let p = t.price * (1 - t.h24 / 130); const out = [];
  for (let i = 120; i >= 0; i--) {
    const o = p; const drift = (t.price - p) / (i + 4); p = Math.max(o * 0.2, o + drift + o * (r() - 0.5) * 0.03);
    out.push({ time: now - i * step, open: o, close: p, high: Math.max(o, p) * (1 + r() * 0.012), low: Math.min(o, p) * (1 - r() * 0.012) });
  }
  return out;
}

const state = {
  watch: new Set<string>([M.WIF, M.POPCAT]),
  following: new Set<string>(['kairo', 'solmaxi']),
  prefs: { trade_fills: true, money_moves: true, new_followers: true, followed_trades: true, push_enabled: true, email_enabled: true } as Record<string, boolean>,
  sol: 4.2, usdc: 310.55,
  pos: [{ mint: M.WIF, qty: 85.2, cost: 1.74 }, { mint: M.BONK, qty: 14_200_000, cost: 0.0000231 }] as { mint: string; qty: number; cost: number }[],
  realized: 142.7, closed: 9, wins: 6,
  orders: new Map<string, any>(),
  me: { id: 'demo-user', handle: 'ezekiel', email: 'demo@zyva.app', bio: 'Demo account · sample data', privacy_mode: 'public', privacy_set: true, pin_set: true, trade_delay_s: 0, wallet_address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', role: 'admin', referral_code: 'DEMO2026' },
  ann: [] as any[],
  ks: [{ key: 'global', enabled: false, reason: null }, { key: 'trading', enabled: false, reason: null }, { key: 'withdrawals', enabled: false, reason: null }] as any[],
  read: false,
};
// Preview a brand-new account: open any page with ?empty=1 (remembered for the tab); ?empty=0 turns it off.
if (typeof window !== 'undefined') {
  try {
    const q = new URLSearchParams(location.search).get('empty');
    if (q === '1') sessionStorage.setItem('zyva_empty', '1'); if (q === '0') sessionStorage.removeItem('zyva_empty');
    if (sessionStorage.getItem('zyva_empty') === '1') { state.sol = 0; state.usdc = 0; state.pos = []; state.realized = 0; state.closed = 0; state.wins = 0; }
  } catch { /* storage blocked */ }
}
const EMPTY_ACCT = typeof window !== 'undefined' && (() => { try { return sessionStorage.getItem('zyva_empty') === '1'; } catch { return false; } })();

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const TRADERS: Record<string, any> = {
  kairo: { handle: 'kairo', bio: 'Momentum + risk first. Small size, many reps.', followers: 1284, following: 41, tradeCount: 412, pnl: [310.2, 1840.5, 9420.8], win: 64, ret: 38.2, best: { symbol: 'POPCAT', pnlUsd: '1240.50' } },
  solmaxi: { handle: 'solmaxi', bio: 'Only liquid names. Patience pays.', followers: 902, following: 12, tradeCount: 188, pnl: [-42.1, 720.4, 5310.0], win: 58, ret: 21.7, best: { symbol: 'JUP', pnlUsd: '690.00' } },
  nova: { handle: 'nova', bio: 'Degen with a stop loss.', followers: 640, following: 90, tradeCount: 903, pnl: [88.4, 560.9, 2210.3], win: 51, ret: 14.1, best: { symbol: 'PNUT', pnlUsd: '455.10' } },
  ezekiel: { handle: 'ezekiel', bio: 'Demo account · sample data', followers: 3, following: 2, tradeCount: 24, pnl: [18.3, 142.7, 142.7], win: 67, ret: 12.4, best: { symbol: 'WIF', pnlUsd: '61.20' } },
};
const recentTrades = (h: string) => [
  { id: h + '1', order_id: 'o1', side: 'buy', symbol: 'WIF', mint: M.WIF, gross_usd: '240.00', block_time: ago(9), pnl_usd: null },
  { id: h + '2', order_id: 'o2', side: 'sell', symbol: 'POPCAT', mint: M.POPCAT, gross_usd: '812.40', block_time: ago(64), pnl_usd: '212.90' },
  { id: h + '3', order_id: 'o3', side: 'buy', symbol: 'BONK', mint: M.BONK, gross_usd: '150.00', block_time: ago(260), pnl_usd: null },
  { id: h + '4', order_id: 'o4', side: 'sell', symbol: 'PNUT', mint: M.PNUT, gross_usd: '96.10', block_time: ago(900), pnl_usd: '-18.40' },
];

function portfolio() {
  const positions = state.pos.filter((p) => p.qty > 0).map((p) => {
    const t = tok(p.mint); const value = p.qty * t.price;
    return { mint: p.mint, symbol: t.symbol, name: t.name, logo: null, risk: t.risk, qty: String(+p.qty.toPrecision(8)), priceUsd: t.price, valueUsd: value.toFixed(2), avgCostUsd: String(p.cost), unrealizedPnlUsd: (value - p.qty * p.cost).toFixed(2), realizedPnlUsd: '0', externalBasis: false };
  });
  const balances = [{ asset: 'SOL', amount: state.sol.toFixed(4), usd: state.sol * SOL }, { asset: 'USDC', amount: state.usdc.toFixed(2), usd: state.usdc }, { asset: 'USDT', amount: '0', usd: 0 }];
  const unreal = positions.reduce((a, p) => a + Number(p.unrealizedPnlUsd), 0);
  return { balances, positions, totals: { balancesUsd: balances.reduce((a, b) => a + b.usd, 0), positionsUsd: positions.reduce((a, p) => a + Number(p.valueUsd), 0), realizedPnlUsd: state.realized.toFixed(2), unrealizedPnlUsd: unrealU(unreal), winRate: state.closed ? (state.wins / state.closed) * 100 : 0, closedTrades: state.closed, returnPct: 12.4 } };
}
const unrealU = (n: number) => n.toFixed(2);

const extraNotifs: any[] = [];
const notifs = () => [
  ...extraNotifs,
  { id: 4, kind: 'followed.trade', title: '@kairo made a move', body: 'new position WIF · $240', url: `/trade/${M.WIF}`, read_at: state.read ? ago(1) : null, created_at: ago(9), payload: {} },
  { id: 3, kind: 'trade.confirmed', title: 'Trade confirmed', body: 'Your sell of POPCAT went through', url: '/home', read_at: state.read ? ago(1) : null, created_at: ago(64), payload: {} },
  { id: 2, kind: 'deposit.completed', title: 'Deposit received', body: 'USDC deposit completed', url: '/transactions', read_at: ago(300), created_at: ago(320), payload: {} },
  { id: 1, kind: 'follower.new', title: 'New follower', body: '@nova followed you', url: '/u/nova', read_at: ago(900), created_at: ago(1200), payload: {} },
];

function feeFor(usd: number) { return usd >= 5000 ? [20, 'T5'] : usd >= 1000 ? [25, 'T4'] : usd >= 250 ? [30, 'T3'] : usd >= 50 ? [40, 'T2'] : [50, 'T1']; }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bad = (code: string, detail: string, status = 422) => { const e: any = new Error(detail); e.code = code; e.status = status; throw e; };

export async function demoApi(path: string, init: RequestInit = {}): Promise<any> {
  await sleep(90);
  const method = (init.method ?? 'GET').toUpperCase();
  const [p, qs = ''] = path.split('?'); const q = new URLSearchParams(qs);
  const body = init.body ? JSON.parse(String(init.body)) : {};
  let m: RegExpMatchArray | null;

  if (p === '/me') { if (method === 'PATCH') { Object.assign(state.me, { handle: body.handle ?? state.me.handle, bio: body.bio ?? state.me.bio, privacy_mode: body.privacyMode ?? state.me.privacy_mode, trade_delay_s: body.tradeDelaySec ?? state.me.trade_delay_s }); return { ok: true }; } return { user: state.me }; }
  if (p === '/announcements') return { items: state.ann.filter((a) => a.active) };
  if (p === '/auth/session' || p === '/auth/logout') return { ok: true };
  if (p === '/pin') return method === 'GET' ? { set: true, lockedUntil: null } : { ok: true };
  if (p === '/pin/verify' || p === '/pin/reset') return { ok: true };
  if (p === '/auth/step-up') return { ok: true, nonce: 'demo', message: 'demo' };
  if (p === '/portfolio') return portfolio();
  if (p === '/markets/majors') return { tokens: TOKENS.filter((t) => t.major).map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, wrapped: t.symbol === 'BTC' || t.symbol === 'ETH', priceUsd: t.price, change24h: t.h24, volume24h: t.vol, liquidityUsd: t.liq, marketCap: t.mc, imageUrl: null })) };
  if (p === '/trending') return { tokens: [...TOKENS.filter((t) => !t.major)].sort((a, b) => b.h1 - a.h1).map((t) => ({ pool: t.mint + 'pool', mint: t.mint, symbol: t.symbol, name: t.name, priceUsd: t.price, change24h: t.h24, volume24h: t.vol, liquidityUsd: t.liq })) };
  if (p === '/tokens/search') { const s = (q.get('q') ?? '').toLowerCase(); return { results: TOKENS.filter((t) => t.symbol.toLowerCase().includes(s) || t.name.toLowerCase().includes(s) || t.mint === q.get('q')).map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, priceUsd: t.price, change: { h24: t.h24 }, liquidityUsd: t.liq, imageUrl: null })) }; }
  if ((m = p.match(/^\/tokens\/([^/]+)\/holders$/))) { const t = tok(m[1]); return { items: [['kairo', 5200000, 0.82, 940], ['solmaxi', 3100000, 1.1, 310], ['nova', 1800000, 0.64, -42], ['ape_lord', 960000, 1.3, 0]].map(([h, q, c, r]) => ({ handle: h, qty: String((Number(q) / Math.max(t.price, 0.00001)) % 9_000_000 + 1000), avg_cost_usd: String(Number(c) * t.price), realized_pnl_usd: String(r), opened_at: new Date().toISOString() })) }; }
  if ((m = p.match(/^\/tokens\/([^/]+)\/candles$/))) return { candles: candles(m[1], q.get('tf') ?? '5m') };
  if ((m = p.match(/^\/tokens\/([^/]+)\/trades$/))) return { items: [['kairo', 'buy', 240, 4], ['solmaxi', 'sell', 810.4, 11], ['nova', 'buy', 95, 24], ['ape_lord', 'buy', 410, 40], ['sol_sensei', 'sell', 150, 58]].map(([h, s, g, mins], i) => ({ id: i, handle: h, side: s, gross_usd: String(g), block_time: new Date(Date.now() - Number(mins) * 5 * 60_000).toISOString() })) };
  if ((m = p.match(/^\/tokens\/([^/]+)$/))) { const t = tok(m[1]); return { token: { mint: t.mint, symbol: t.symbol, name: t.name, decimals: t.dec, logo: null, verified: t.risk === 'low', blocked: false, risk: { level: t.risk, reasons: t.reasons } }, market: { priceUsd: t.price, marketCap: t.mc, fdv: t.mc, liquidityUsd: t.liq, volume24h: t.vol, dex: t.dex, change: { m5: t.h1 / 5, h1: t.h1, h6: t.h24 / 3, h24: t.h24 } } }; }

  if (p === '/watchlist') {
    if (method === 'POST') { state.watch.add(body.mint); return { ok: true }; }
    if (method === 'DELETE') { state.watch.delete(q.get('mint') ?? ''); return { ok: true }; }
    return { max: 200, items: [...state.watch].map((mm) => { const t = tok(mm); return { mint: mm, symbol: t.symbol, logo_url: null, marketCap: t.mc, volume24h: t.vol, priceUsd: t.price, change1h: t.h1, change24h: t.h24 }; }) };
  }
  if (p === '/feed') return { nextCursor: null, items: [
    { id: 5, kind: 'new_position', usd_value: '240', pnl_usd: null, created_at: ago(9), handle: 'kairo', symbol: 'WIF', mint: M.WIF, logo_url: null, action: { type: 'view', href: `/trade/${M.WIF}` } },
    { id: 4, kind: 'closed_position', usd_value: '812.40', pnl_usd: '212.90', created_at: ago(64), handle: 'kairo', symbol: 'POPCAT', mint: M.POPCAT, logo_url: null, action: { type: 'view', href: `/trade/${M.POPCAT}` } },
    { id: 3, kind: 'buy', usd_value: '1500', pnl_usd: null, created_at: ago(130), handle: 'solmaxi', symbol: 'JUP', mint: M.JUP, logo_url: null, action: { type: 'view', href: `/trade/${M.JUP}` } },
    { id: 2, kind: 'sell', usd_value: '96.10', pnl_usd: '-18.40', created_at: ago(300), handle: 'nova', symbol: 'PNUT', mint: M.PNUT, logo_url: null, action: { type: 'view', href: `/trade/${M.PNUT}` } },
  ] };
  if ((m = p.match(/^\/follows\/([^/]+)$/)) && method === 'DELETE') { state.following.delete(m[1]); return { ok: true }; }
  if (p === '/follows' && method === 'POST') { state.following.add(body.handle); return { ok: true }; }
  if (p === '/traders/search') { const t = (q.get('q') ?? '').toLowerCase(); return { items: ['kairo', 'solmaxi', 'nova', 'ape_lord'].filter((h) => h.startsWith(t.replace(/^@/, ''))).map((h, i) => ({ handle: h, trades: 400 - i * 70 })) }; }
  if ((m = p.match(/^\/traders\/([^/]+)$/))) {
    const t = TRADERS[m[1]]; if (!t) bad('NOT_FOUND', 'Trader not found', 404);
    const own = m[1] === state.me.handle || m[1] === 'ezekiel';
    return { handle: t.handle, bio: t.bio, joinedAt: ago(60 * 24 * 90), followers: t.followers, following: t.following, tradeCount: t.tradeCount, isFollowing: state.following.has(t.handle), isOwner: own,
      stats: { realizedPnlUsd: { d7: String(t.pnl[0]), d30: String(t.pnl[1]), all: String(t.pnl[2]) }, winRate: t.win, returnPct: t.ret, closedTrades: 40, bestTrade: t.best }, recentTrades: recentTrades(t.handle), disclaimer: 'Not financial advice. Past performance does not guarantee future results.' };
  }
  if (p === '/leaderboard') { const mult = { '24h': 0.08, '7d': 0.3, '30d': 1, all: 3.4 }[q.get('window') ?? '7d'] ?? 1; return { window: q.get('window'), disclaimer: 'Realized PnL only. Not financial advice.', items: [['kairo', 1840.5, 64, 1284], ['solmaxi', 720.4, 58, 902], ['nova', 560.9, 51, 640], ['ape_lord', 410.2, 47, 310], ['sol_sensei', 388.0, 61, 255], ['moonmath', 120.7, 55, 98]].map(([h, pnl, w, f], i) => ({ rank: i + 1, handle: h, pnl_usd: String(+(Number(pnl) * mult).toFixed(2)), sells: 12 + i * 3, win_rate: String(w), followers: f, is_following: state.following.has(h as string) })) }; }
  if (p === '/rewards') return { code: 'DEMO2026', link: 'https://zyva.app/login?ref=DEMO2026', invited: 3, traded: 2, earnings: { pending: 4.2, paid: 12.5, ratePct: 20, months: 12 }, payouts: [], recent: [{ handle: 'nova', created_at: ago(1200) }, { handle: 'moonmath', created_at: ago(3000) }, { handle: 'sol_sensei', created_at: ago(5000) }] };
  if (p === '/notifications') { if (method === 'POST') { state.read = true; return { ok: true }; } const items = notifs(); return { items, unread: items.filter((i) => !i.read_at).length }; }
  if (p === '/notifications/prefs') { if (method === 'PUT') { state.prefs = body; return { ok: true }; } return { prefs: state.prefs }; }
  if (p === '/notifications/push') return { ok: true };

  if (p === '/wallet/balances') return { holdings: [], failed: [], totalUsd: 0 };
  if (p === '/wallet/sync') return { ok: true, wallets: 0 };
  if (p === '/wallet/deposit-address') { const chain = q.get('chain') ?? 'solana'; const asset = q.get('asset') ?? 'SOL'; const base = state.me.wallet_address as string;
    const fake: Record<string, string> = { bitcoin: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', tron: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', xrp: 'rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh', cardano: 'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x', dogecoin: 'D8vFz4p1L37jdg47HXKEiTBSdW3GepMnEq', litecoin: 'ltc1qg9stkxrszkdqsuj92lm4c7akvk36zvhqw7p6ur', ton: 'UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG' };
    const addr = chain === 'solana' ? base : ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'avalanche'].includes(chain) ? '0x71C7656EC7ab88b098defB751B7401B5f6d8976F' : fake[chain] ?? base;
    return { asset, chain, address: addr, comingSoon: false, minDeposit: null, warning: `Only send ${asset.length > 12 ? 'this token' : asset} on the ${chain === 'bsc' ? 'BNB Smart Chain' : chain[0].toUpperCase() + chain.slice(1)} network to this address. Sending anything else, or using another network, may result in permanent loss of funds.` }; }
  if (p === '/wallet/history') return { nextCursor: null, items: EMPTY_ACCT ? [] : [
    { kind: 'trade', asset: 'WIF', status: 'confirmed', at: ago(40), usd: '149.80', detail: 'Buy · fee $0.75', explorer: '#' },
    { kind: 'deposit', asset: 'USDC', status: 'completed', at: ago(320), usd: '500.00', detail: '', explorer: '#' },
    { kind: 'withdrawal', asset: 'SOL', status: 'confirmed', at: ago(2000), usd: '84.20', detail: 'to 9xQe…4kLm', explorer: '#' },
    { kind: 'deposit', asset: 'SOL', status: 'completed', at: ago(4000), usd: '421.00', detail: '', explorer: '#' } ] };
  if (p.startsWith('/limit-orders')) return method === 'POST' ? { ids: ['d1'], currentPriceUsd: 1 } : method === 'DELETE' ? { status: 'cancelled' } : { items: [] };
  if (p === '/wallet/withdrawals') return { id: 'w1', status: 'held', message: 'First withdrawal to a new address is held for 24 hours (demo).', releaseAt: new Date(Date.now() + 86_400_000).toISOString() };

  if (p === '/quotes') {
    const t = tok(body.mint); const buy = body.side === 'buy';
    const inUsd = buy ? Number(body.amount) * (body.quoteAsset === 'SOL' ? SOL : 1) : ((body.percent ? (state.pos.find((x) => x.mint === body.mint)?.qty ?? 0) * body.percent / 100 : Number(body.amount)) * t.price);
    if (!(inUsd > 0)) bad('INVALID', 'Enter an amount');
    if (inUsd < 5) bad('BELOW_MIN_SIZE', 'Minimum trade size is $5.00');
    const [bps, tier] = feeFor(inUsd); const feeUsd = (inUsd * (bps as number)) / 10_000; const netUsd = inUsd - feeUsd;
    const qDec = body.quoteAsset === 'SOL' ? 9 : 6; const qPrice = body.quoteAsset === 'SOL' ? SOL : 1;
    const estOut = buy ? (netUsd / t.price) * 10 ** t.dec : (netUsd / qPrice) * 10 ** qDec;
    const id = 'q' + Math.random().toString(36).slice(2, 9);
    state.orders.set(id, { quote: body, t, inUsd, feeUsd, bps, tier });
    return { quoteId: id, estOut: String(Math.floor(estOut)), minOut: String(Math.floor(estOut * 0.99)), expiresAt: new Date(Date.now() + 30_000).toISOString(), quoteAsset: body.quoteAsset,
      disclosure: { zyvaFee: { rateBps: bps, usd: feeUsd.toFixed(2), tier, amount: '0', asset: body.quoteAsset }, networkFee: { lamports: '5000' }, priceImpactPct: '0.0012', maxSlippageBps: body.slippageBps, notionalUsd: inUsd.toFixed(2) } };
  }
  if (p === '/orders' && method === 'POST') {
    const o = state.orders.get(body.quoteId); if (!o) bad('QUOTE_EXPIRED', 'Quote expired', 410);
    o.created = Date.now(); o.id = 'ord' + body.quoteId; state.orders.set(o.id, o);
    return { orderId: o.id };
  }
  if ((m = p.match(/^\/orders\/([^/]+)$/))) {
    const o = state.orders.get(m[1]); if (!o) bad('NOT_FOUND', 'Order not found', 404);
    const age = Date.now() - o.created;
    if (age < 2200) return { order: { id: m[1], status: 'submitted', tx_hash: 'DemoTx' + m[1], error_code: null, error_detail: null }, fill: null };
    if (!o.settled) {
      o.settled = true;
      { const buy0 = o.quote.side === 'buy'; const body0 = `${buy0 ? 'Bought' : 'Sold'} ${o.t.symbol} · $${o.inUsd.toFixed(2)}`;
        extraNotifs.unshift({ id: 100 + extraNotifs.length, kind: 'trade.confirmed', title: 'Trade confirmed', body: body0, url: '/transactions', read_at: null, created_at: new Date().toISOString(), payload: {} }); state.read = false;
        useToasts.getState().push({ title: 'Trade confirmed', body: body0, href: '/transactions' }); } const buy = o.quote.side === 'buy'; const qty = (buy ? (o.inUsd - o.feeUsd) / o.t.price : o.inUsd / o.t.price);
      if (buy) { if (o.quote.quoteAsset === 'SOL') state.sol -= Number(o.quote.amount); else state.usdc -= Number(o.quote.amount);
        const pos = state.pos.find((x) => x.mint === o.t.mint); if (pos) { pos.cost = (pos.cost * pos.qty + o.t.price * qty) / (pos.qty + qty); pos.qty += qty; } else state.pos.push({ mint: o.t.mint, qty, cost: o.t.price }); }
      else { const pos = state.pos.find((x) => x.mint === o.t.mint); if (pos) { const sold = Math.min(pos.qty, qty); state.realized += sold * (o.t.price - pos.cost) - o.feeUsd; pos.qty -= sold; }
        if (o.quote.quoteAsset === 'SOL') state.sol += (o.inUsd - o.feeUsd) / SOL; else state.usdc += o.inUsd - o.feeUsd; }
    }
    return { order: { id: m[1], status: 'finalized', tx_hash: 'DemoTx' + m[1], error_code: null, error_detail: null }, fill: { fee_rate_bps: o.bps, fee_tier: o.tier, fee_usd: o.feeUsd.toFixed(2), gas_usd: '0.0008', price_usd: String(o.t.price) } };
  }

  // ---- admin ----
  if (p === '/smart-money') return { items: [{ mint: TOKENS[1]?.mint ?? 'x', symbol: TOKENS[1]?.symbol ?? 'WIF', logo: null, wallets: 3, usd: 4200, lastAt: ago(8), who: ['Whale 1', 'Sniper A'] }, { mint: TOKENS[2]?.mint ?? 'y', symbol: TOKENS[2]?.symbol ?? 'JUP', logo: null, wallets: 2, usd: 1800, lastAt: ago(21), who: ['@kairo'] }] };
  if (p === '/admin/smart-wallets') return { items: [{ address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', label: 'Whale 1', active: true }, { address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', label: 'Sniper A', active: true }] };
  if (p === '/admin/reconcile') return { days: Number(q.get('days') ?? 7), checked: 912, mismatches: [] };
  if (p === '/admin/earnings') { const days = Number(q.get('days') ?? 30); const daily = Array.from({ length: Math.min(days, 14) }, (_, i) => { const v = 90000 + ((i * 37) % 11) * 12000; return { day: new Date(Date.now() - i * 86400_000).toISOString(), volume: String(v), fees: (v * 0.0038).toFixed(2), trades: 600 + i * 17 }; }); const fees = daily.reduce((a, d) => a + Number(d.fees), 0); const vol = daily.reduce((a, d) => a + Number(d.volume), 0);
    return { days, totals: { fees: String(fees), volume: String(vol), trades: daily.reduce((a, d) => a + d.trades, 0), traders: 214, network_fees_paid_by_users: '310.20' }, periods: { d1: daily[0].fees, d7: String(fees), d30: String(fees * 2.1), all_time: String(fees * 2.6) }, daily,
      byTier: [['T1', 50, 0.18], ['T2', 40, 0.27], ['T3', 30, 0.3], ['T4', 25, 0.15], ['T5', 20, 0.1]].map(([tier, bps, sh]: any) => ({ tier, rate_bps: bps, fees: (fees * sh).toFixed(2), volume: ((fees * sh) / (bps / 10000)).toFixed(2), trades: Math.round(1200 * sh) })),
      byAsset: [{ asset: 'SOL', fees: (fees * 0.7).toFixed(2), trades: 5400 }, { asset: 'USDC', fees: (fees * 0.3).toFixed(2), trades: 2300 }],
      byToken: TOKENS.slice(0, 5).map((t, i) => ({ symbol: t.symbol, address: t.mint, fees: (fees * (0.3 - i * 0.05)).toFixed(2), volume: (vol * (0.3 - i * 0.05)).toFixed(2), trades: 900 - i * 120 })),
      topPayers: ['kairo', 'solmaxi', 'nova', 'ape_lord', 'ezekiel'].map((h, i) => ({ handle: h, fees: (fees * (0.12 - i * 0.02)).toFixed(2), volume: (vol * (0.12 - i * 0.02)).toFixed(2), trades: 400 - i * 70 })), swaps: [{ engine: 'lifi', swaps: 41, volume: '18200.00', fees: '54.60' }, { engine: 'thorchain', swaps: 9, volume: '6100.00', fees: '30.50' }] }; }
  if (p === '/admin/stats') return { users: { total: '1842', new24h: '67', suspended: '3' }, orders24h: [{ status: 'finalized', n: '912' }, { status: 'failed', n: '14' }, { status: 'expired', n: '9' }], volume: { volume24h: '1284330.20', fees24h: '4812.77', fills24h: '912' }, withdrawals: { waiting: '4', inflight: '1' }, deposits: { pending: '2', unsupported: '1' }, swaps: { inflight: '2', stuck: '0', failed24h: '1' }, failedOrders24h: '23', openOrders: '6',
    daily: Array.from({ length: 7 }, (_, i) => ({ day: new Date(Date.now() - (6 - i) * 86_400_000).toISOString(), volume: String(800_000 + i * 70_000), fees: String(3000 + i * 260), trades: String(600 + i * 45) })) };
  if (p === '/admin/users') return { nextCursor: null, items: ['kairo', 'solmaxi', 'nova', 'ape_lord', 'ezekiel'].map((h, i) => ({ id: 'u' + i, handle: h, email: h + '@mail.com', status: h === 'ape_lord' ? 'suspended' : 'active', role: h === 'ezekiel' ? 'admin' : 'user', privacy_mode: 'public', created_at: ago(1000 * (i + 1)), wallet: null, trades: String(400 - i * 70) })) };
  if ((m = p.match(/^\/admin\/users\/([^/]+)$/))) return method === 'PATCH' ? { ok: true } : { user: { id: m[1], handle: 'kairo', email: 'kairo@mail.com', status: 'active', role: 'user', wallet: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', suspended_reason: null }, stats: { volume: '84210.50', fees: '312.10', trades: '412' },
    orders: [{ id: 'a', side: 'buy', status: 'finalized', error_code: null, created_at: ago(9) }, { id: 'b', side: 'sell', status: 'failed', error_code: 'SIMULATION_FAILED', created_at: ago(90) }], withdrawals: [{ id: 'w', asset: 'SOL', usd_value: '420', to_address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', status: 'confirmed' }], deposits: [{ id: 'd', asset: 'USDC', status: 'completed', supported: true }] };
  if (p === '/admin/orders') return { nextCursor: null, items: [['kairo', 'buy', 'finalized', 240], ['solmaxi', 'sell', 'finalized', 812], ['nova', 'buy', 'failed', 96], ['kairo', 'sell', 'submitted', 150]].map(([h, s, st, usd], i) => ({ id: 'o' + i, handle: h, side: s, status: st, notional_usd: String(usd), fee_usd: (Number(usd) * 0.004).toFixed(2), tx_hash: null, error_code: st === 'failed' ? 'SLIPPAGE_EXCEEDED' : null, created_at: ago(i * 15 + 3), updated_at: ago(i * 15) })) };
  if ((m = p.match(/^\/admin\/orders\/([^/]+)$/))) return { order: { id: m[1], handle: 'kairo', side: 'buy', status: 'finalized', fee_bps: 40, fee_tier: 'T2', fee_schedule_version: 1, fee_usd: '0.96', notional_usd: '240.00', tx_hash: '5Demo' + 'x'.repeat(60), error_code: null }, transitions: [{ from_status: null, to_status: 'quoted', at: ago(10) }, { from_status: 'quoted', to_status: 'submitted', at: ago(9.9) }, { from_status: 'submitted', to_status: 'finalized', at: ago(9.8), note: 'filled' }], fill: { price_usd: '2.31', gas_usd: '0.0008' } };
  if (p === '/admin/withdrawals') { if (method === 'PATCH') return { ok: true }; return { items: [{ id: 'w1', handle: 'nova', asset: 'SOL', chain_id: 'solana', usd_value: '2400', to_address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', status: 'held', release_at: new Date(Date.now() + 7 * 3600_000).toISOString(), created_at: ago(60) }, { id: 'w2', handle: 'kairo', asset: 'USDC', chain_id: 'base', usd_value: '500', to_address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', status: 'confirmed', release_at: null, created_at: ago(500) }] }; }
  if ((m = p.match(/^\/admin\/withdrawals\/[^/]+$/))) return { ok: true };
  if (p === '/admin/kill-switches') { if (method === 'PUT') { const i = state.ks.findIndex((k) => k.key === body.key); const row = { key: body.key, enabled: body.enabled, reason: body.reason }; if (i >= 0) state.ks[i] = row; else state.ks.push(row); return { ok: true }; } return { items: state.ks }; }
  if (p === '/admin/fee-schedules') { if (method === 'POST') return { ok: true, version: 2 }; return { items: [{ version: 1, effective_from: '2026-11-01T00:00:00Z', tiers: [{ tier: 'T1', minUsd: '5.00', maxUsd: '50.00', rateBps: 50 }, { tier: 'T2', minUsd: '50.00', maxUsd: '250.00', rateBps: 40 }, { tier: 'T3', minUsd: '250.00', maxUsd: '1000.00', rateBps: 30 }, { tier: 'T4', minUsd: '1000.00', maxUsd: '5000.00', rateBps: 25 }, { tier: 'T5', minUsd: '5000.00', maxUsd: null, rateBps: 20 }] }] }; }
  if (p === '/admin/announcements') { if (method === 'POST') { state.ann.unshift({ id: Date.now(), message: body.message, level: body.level, active: true, created_at: new Date().toISOString() }); return { ok: true }; } if (method === 'PATCH') { const a = state.ann.find((x) => x.id === body.id); if (a) a.active = body.active; return { ok: true }; } return { items: state.ann }; }
  if (p === '/admin/audit') return { nextCursor: null, items: [{ id: 3, action: 'killswitch.off', target_type: 'kill_switch', target_id: 'trading', detail: { reason: 'incident resolved' }, created_at: ago(30), actor: 'ezekiel' }, { id: 2, action: 'killswitch.on', target_type: 'kill_switch', target_id: 'trading', detail: { reason: 'RPC degraded' }, created_at: ago(55), actor: 'ezekiel' }, { id: 1, action: 'user.update', target_type: 'user', target_id: 'u3', detail: { reason: 'wash trading' }, created_at: ago(900), actor: 'ezekiel' }] };

  bad('NOT_FOUND', `Demo has no data for ${method} ${p}`, 404);
}
