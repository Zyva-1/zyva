import { Icon, type IconName } from '@/components/ui/Icon';

/* Product pictures drawn from Zyva's own interface, with sample data. Nothing here is a screenshot or a live number. */

const UP = '#26a69a', DOWN = '#ef5350';
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function candles(n: number, seed: number, w: number, h: number, base = 0.55, drift = -0.004) {
  const r = rnd(seed); let p = base; const out: { o: number; c: number; hi: number; lo: number; x: number }[] = [];
  for (let i = 0; i < n; i++) {
    const o = p; p = Math.max(0.08, Math.min(0.92, p + (r() - 0.46) * 0.075 + drift)); const c = p;
    out.push({ o, c, hi: Math.max(o, c) + r() * 0.03, lo: Math.min(o, c) - r() * 0.03, x: (i + 0.5) * (w / n) });
  }
  return out.map((k) => ({ ...k, y: (v: number) => h - v * h }));
}

export function CandleChart({ n = 44, seed = 7, w = 640, h = 230, className = '' }: { n?: number; seed?: number; w?: number; h?: number; className?: string }) {
  const cs = candles(n, seed, w, h, 0.4, 0.006);
  const bw = (w / n) * 0.56;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} preserveAspectRatio="none" aria-hidden>
      {[0.2, 0.4, 0.6, 0.8].map((g) => <line key={g} x1="0" x2={w} y1={h * g} y2={h * g} stroke="rgba(143,154,201,.10)" />)}
      {cs.map((k, i) => {
        const up = k.c >= k.o, col = up ? UP : DOWN;
        return (
          <g key={i} className="lp-candle" style={{ ['--i' as any]: i }}>
            <line x1={k.x} x2={k.x} y1={k.y(k.hi)} y2={k.y(k.lo)} stroke={col} strokeWidth="1.4" />
            <rect x={k.x - bw / 2} width={bw} y={Math.min(k.y(k.o), k.y(k.c))} height={Math.max(2, Math.abs(k.y(k.o) - k.y(k.c)))} fill={col} rx="1" />
          </g>
        );
      })}
      {cs.map((k, i) => <rect key={`v${i}`} x={k.x - bw / 2} width={bw} y={h - 6 - (((i * 37) % 11) + 2) * 2.2} height={(((i * 37) % 11) + 2) * 2.2} fill={k.c >= k.o ? 'rgba(38,166,154,.28)' : 'rgba(239,83,80,.28)'} />)}
    </svg>
  );
}

export function LineChart({ className = '', color = '#22c55e', seed = 3, up = true }: { className?: string; color?: string; seed?: number; up?: boolean }) {
  const r = rnd(seed); const pts: [number, number][] = []; let y = up ? 62 : 22;
  for (let i = 0; i <= 30; i++) { y += (r() - (up ? 0.62 : 0.38)) * 9; y = Math.max(8, Math.min(72, y)); pts.push([i * 10, y]); }
  const d = pts.map(([x, yy], i) => `${i ? 'L' : 'M'}${x},${yy.toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 300 80" className={className} preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id={`g${seed}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path className="lp-area" d={`${d} L300,80 L0,80 Z`} fill={`url(#g${seed})`} />
      <path className="lp-line" d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const COIN: Record<string, string> = { BTC: '#f7931a', ETH: '#627eea', SOL: '#14f195', USDC: '#2775ca', USDT: '#26a17b', WIF: '#c08a5b', JUP: '#2fb7a6', BONK: '#f6a623', POPCAT: '#7aa2ff', PNUT: '#c9a26b', RAY: '#5a4bd6' };
export function Coin({ s, size = 32 }: { s: string; size?: number }) {
  return <span className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ width: size, height: size, background: COIN[s] ?? '#4a5aa8', fontSize: size * 0.34 }}>{s.slice(0, s.length > 3 ? 2 : 3)}</span>;
}

const NAV: IconName[] = ['home', 'trending', 'swap', 'users', 'wallet', 'bell'];

/** The desktop dashboard: balance, coin list, live chart and the fast-action panel. */
export function DashboardMock({ className = '' }: { className?: string }) {
  return (
    <div className={`lp-win overflow-hidden ${className}`}>
      <div className="flex items-center gap-2 border-b border-white/[.07] px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        <span className="mx-auto hidden rounded-full bg-white/[.05] px-4 py-1 text-[10px] text-muted sm:block">app.zyva.io/home</span>
      </div>
      <div className="grid grid-cols-[44px_1fr] sm:grid-cols-[52px_1fr]">
        <div className="flex flex-col items-center gap-3 border-r border-white/[.06] py-4">
          {NAV.map((n, i) => <span key={n} className={`flex h-8 w-8 items-center justify-center rounded-xl ${i === 0 ? 'bg-brand/20 text-brand' : 'text-muted'}`}><Icon name={n} size={16} /></span>)}
        </div>
        <div className="grid gap-3 p-3 sm:p-4 lg:grid-cols-[210px_1fr_190px]">
          <div className="rounded-2xl border border-brand/25 p-3.5" style={{ background: 'radial-gradient(240px 120px at 90% -10%, rgba(120,150,255,.5), transparent 65%), linear-gradient(140deg,#2b47cf,#16226e 60%,#0d1450)' }}>
            <p className="text-[10px] font-semibold text-white/80">My balance</p>
            <p className="num mt-1 text-2xl font-extrabold leading-none">$2,481.30</p>
            <p className="mt-1.5"><span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-semibold text-up">+$182.40</span> <span className="text-[10px] text-white/60">unrealized</span></p>
            <ul className="mt-3 space-y-2">
              {[['BTC', 'Bitcoin', '$640.00'], ['ETH', 'Ethereum', '$412.10'], ['SOL', 'Solana', '$1,102.80'], ['USDC', 'USD Coin', '$326.40']].map(([s, n, v]) => (
                <li key={s} className="flex items-center gap-2"><Coin s={s} size={22} /><span className="flex-1 text-[11px] font-semibold leading-tight">{n}<span className="block text-[9px] font-normal text-white/55">{s}</span></span><span className="num text-[11px] font-semibold">{v}</span></li>))}
            </ul>
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-[10px] font-bold"><span className="rounded-full bg-brand py-1.5 text-center text-bg">Deposit</span><span className="rounded-full border border-white/15 py-1.5 text-center">Withdraw</span></div>
          </div>
          <div className="lp-card min-w-0 p-3">
            <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs font-semibold"><Coin s="SOL" size={22} />SOL <span className="font-normal text-muted">Solana</span></span><span className="flex gap-1">{['1m', '5m', '15m', '1h', '1d'].map((t, i) => <span key={t} className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${i === 1 ? 'bg-brand text-bg' : 'bg-white/[.06] text-muted'}`}>{t}</span>)}</span></div>
            <p className="num mt-2 text-lg font-bold">$172.48 <span className="text-xs font-semibold text-up">+3.19%</span></p>
            <CandleChart className="mt-1 h-[170px] w-full sm:h-[200px]" />
          </div>
          <div className="lp-card hidden p-3 lg:block">
            <p className="text-xs font-semibold">Fast action <span className="font-normal text-muted">· SOL</span></p>
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-white/[.05] p-1 text-[10px] font-semibold"><span className="rounded-lg bg-white/15 py-1 text-center">Market</span><span className="py-1 text-center text-muted">Limit</span></div>
            <div className="mt-2 rounded-xl bg-white/[.05] p-2.5"><p className="flex justify-between text-[9px] text-muted"><span>You pay</span><span>Max</span></p><p className="mt-1 flex items-center justify-between"><span className="num text-lg font-bold">25</span><span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">USDC</span></p></div>
            <div className="mt-1.5 rounded-xl bg-white/[.05] p-2.5"><p className="text-[9px] text-muted">You receive (est.)</p><p className="mt-1 flex items-center justify-between"><span className="num text-lg font-bold">0.1448</span><span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">SOL</span></p></div>
            <p className="mt-2 flex justify-between text-[9px] text-muted"><span>Zyva fee</span><span className="num text-slate-200">$0.13</span></p>
            <p className="flex justify-between text-[9px] text-muted"><span>Price impact</span><span className="num text-slate-200">0.01%</span></p>
            <span className="mt-2.5 block rounded-full bg-up py-2 text-center text-[11px] font-bold text-black">Buy SOL</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The phone app: balance, actions, assets, bottom navigation. */
export function PhoneMock({ className = '' }: { className?: string }) {
  return (
    <div className={`relative mx-auto w-[250px] rounded-[2.4rem] border border-white/15 bg-[#05081f] p-2 shadow-[0_40px_90px_-30px_rgba(40,70,230,.6)] ${className}`}>
      <div className="overflow-hidden rounded-[2rem] bg-bg">
        <div className="mx-auto mt-2 h-4 w-20 rounded-full bg-black" />
        <div className="space-y-3 px-3.5 pb-3 pt-3">
          <div className="flex items-center justify-between"><span className="text-sm font-bold text-brand">zyva</span><span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-muted"><Icon name="bell" size={14} /></span></div>
          <div className="rounded-2xl border border-brand/25 p-3" style={{ background: 'radial-gradient(200px 100px at 90% -10%, rgba(120,150,255,.5), transparent 65%), linear-gradient(140deg,#2b47cf,#16226e 60%,#0d1450)' }}>
            <p className="text-[9px] text-white/75">Total balance</p>
            <p className="num text-[26px] font-extrabold leading-tight">$2,481.30</p>
            <p className="text-[10px] font-semibold text-up">+7.9% today</p>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[9px] font-bold">{['Deposit', 'Swap', 'Withdraw'].map((a, i) => <span key={a} className={`rounded-full py-1.5 ${i === 1 ? 'bg-brand text-bg' : 'border border-white/15'}`}>{a}</span>)}</div>
          </div>
          <div className="flex gap-1.5">{['Assets', 'Feed', 'Orders'].map((t, i) => <span key={t} className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${i === 0 ? 'bg-white text-bg' : 'bg-white/[.06] text-muted'}`}>{t}</span>)}</div>
          <ul className="space-y-2.5">
            {[['SOL', 'Solana', '$1,102.80', '+3.2%', true], ['WIF', 'dogwifhat', '$412.10', '+11.4%', true], ['JUP', 'Jupiter', '$326.40', '−1.8%', false], ['ETH', 'Ethereum', '$640.00', '+0.9%', true]].map(([s, n, v, c, u]) => (
              <li key={String(s)} className="flex items-center gap-2.5"><Coin s={String(s)} size={28} /><span className="flex-1 text-[11px] font-semibold leading-tight">{n}<span className="block text-[9px] font-normal text-muted">{s}</span></span><span className="text-right"><span className="num block text-[11px] font-semibold">{v}</span><span className={`num block text-[9px] font-semibold ${u ? 'text-up' : 'text-down'}`}>{c}</span></span></li>))}
          </ul>
        </div>
        <div className="flex justify-around border-t border-white/[.07] bg-panel/80 px-4 py-2.5 text-muted">{(['home', 'swap', 'users', 'user'] as IconName[]).map((n, i) => <span key={n} className={i === 0 ? 'text-brand' : ''}><Icon name={n} size={17} /></span>)}</div>
      </div>
    </div>
  );
}

/** Buy / sell panel with the fee shown before confirming. */
export function TradeMock({ className = '' }: { className?: string }) {
  return (
    <div className={`lp-win p-4 ${className}`}>
      <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-bold"><Coin s="WIF" size={26} />WIF <span className="text-xs font-normal text-muted">dogwifhat</span></span><span className="rounded-full bg-up/15 px-2 py-0.5 text-[10px] font-semibold text-up">Low risk</span></div>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-xs font-semibold"><span className="rounded-xl bg-white/15 py-2 text-center">Market</span><span className="py-2 text-center text-muted">Limit</span></div>
      <div className="mt-3 rounded-2xl bg-white/[.05] p-3.5"><p className="flex justify-between text-[10px] text-muted"><span>You pay</span><span>Balance 1.2 SOL · <b className="text-brand">Max</b></span></p><p className="mt-1.5 flex items-center justify-between"><span className="num text-3xl font-bold">0.5</span><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">SOL</span></p>
        <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[10px] font-semibold text-muted">{['$10', '$25', '$50', '$100'].map((a) => <span key={a} className="rounded-full bg-white/[.06] py-1">{a}</span>)}</div></div>
      <div className="mt-2 rounded-2xl bg-white/[.05] p-3.5"><p className="text-[10px] text-muted">You receive (est.)</p><p className="mt-1.5 flex items-center justify-between"><span className="num text-3xl font-bold">38,210</span><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">WIF</span></p></div>
      <dl className="mt-3 space-y-1.5 text-[11px]">{[['Zyva fee (0.40%)', '$0.34'], ['Network fee', '$0.002'], ['Price impact', '0.04%'], ['Slippage', '1.0%']].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="num font-semibold">{v}</dd></div>)}</dl>
      <span className="mt-3.5 block rounded-full bg-up py-2.5 text-center text-sm font-bold text-black">Buy WIF</span>
    </div>
  );
}

/** Follow-the-best-traders board. */
export function BoardMock({ className = '' }: { className?: string }) {
  const rows = [
    ['kairo', '#7aa2ff', '+$12,480', '+312%', '71%'], ['mintbeam', '#c08a5b', '+$8,904', '+188%', '64%'], ['orca.sol', '#14f195', '+$6,230', '+142%', '68%'], ['delta9', '#f6a623', '+$4,118', '+96%', '59%'],
  ];
  return (
    <div className={`lp-win p-4 ${className}`}>
      <div className="flex items-center justify-between"><p className="text-sm font-bold">Top traders · 7 days</p><span className="flex gap-1 text-[10px] font-semibold">{['24h', '7d', '30d'].map((t, i) => <span key={t} className={`rounded-full px-2 py-0.5 ${i === 1 ? 'bg-brand text-bg' : 'bg-white/[.06] text-muted'}`}>{t}</span>)}</span></div>
      <ul className="lp-stack mt-3 space-y-2">
        {rows.map(([h, c, p, r, w], i) => (
          <li key={h} className="flex items-center gap-3 rounded-2xl bg-white/[.045] p-2.5">
            <span className="num w-4 text-center text-xs font-bold text-muted">{i + 1}</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: c }}>{h[0].toUpperCase()}</span>
            <span className="min-w-0 flex-1 text-xs font-semibold leading-tight">@{h}<span className="block text-[10px] font-normal text-muted">{w} win rate</span></span>
            <span className="text-right"><span className="num block text-xs font-bold text-up">{p}</span><span className="num block text-[10px] text-muted">{r}</span></span>
            <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${i === 1 ? 'border border-white/15 text-slate-200' : 'bg-brand text-bg'}`}>{i === 1 ? 'Following' : 'Follow'}</span>
          </li>))}
      </ul>
      <p className="mt-3 text-center text-[10px] text-muted">Results come from recorded on-chain fills</p>
    </div>
  );
}

/** Take profit / stop loss on one position. */
export function OrdersMock({ className = '' }: { className?: string }) {
  return (
    <div className={`lp-win p-4 ${className}`}>
      <p className="text-sm font-bold">Open orders</p>
      <div className="mt-3 space-y-2.5">
        {[['Take profit', '$0.0052', 'Sell 50%', '+18.4% to go', 62, UP], ['Stop loss', '$0.0031', 'Sell 100%', '−9.2% to go', 38, DOWN], ['Limit buy', '$0.0036', 'Spend $25', '−2.1% to go', 84, '#a3b5ff']].map(([k, p, w, g, f, col], i) => (
          <div key={String(k)} className="rounded-2xl bg-white/[.045] p-3">
            <div className="flex items-center justify-between text-xs"><span className="font-bold">{k} at <span className="num">{p}</span></span><span className="text-[10px] font-semibold text-brand">Waiting</span></div>
            <p className="mt-0.5 text-[10px] text-muted">{w} · {g}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[.08]"><div className="lp-bar h-full rounded-full" style={{ width: `${f}%`, background: String(col), ['--d' as any]: `${300 + i * 250}ms` }} /></div>
          </div>))}
      </div>
      <p className="mt-3 text-center text-[10px] text-muted">Zyva watches the price for you, even when you are offline</p>
    </div>
  );
}

/** Push notifications on a phone lock screen. */
export function AlertsMock({ className = '' }: { className?: string }) {
  const items: [string, string, string, IconName][] = [
    ['Take profit filled', 'WIF: your take profit went through', 'now', 'check'],
    ['@kairo made a move', 'bought more JUP · $240', '2m', 'users'],
    ['WIF alert', 'WIF rose above $2.40 · now $2.41', '6m', 'bell'],
    ['Deposit received', '250 USDC received on Base', '1h', 'arrowDL'],
  ];
  return (
    <div className={`lp-stack space-y-2.5 ${className}`}>
      {items.map(([t, b, w, ic]) => (
        <div key={t} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-panel/90 p-3 shadow-xl backdrop-blur">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/20 text-brand"><Icon name={ic} size={16} /></span>
          <span className="min-w-0 flex-1 text-xs font-semibold leading-tight">{t}<span className="mt-0.5 block truncate text-[11px] font-normal text-muted">{b}</span></span>
          <span className="text-[10px] text-muted">{w}</span>
        </div>))}
    </div>
  );
}

/** Hero product picture: balance, a live-looking chart and the asset list, in one calm panel. */
export function HeroShot({ className = '' }: { className?: string }) {
  return (
    <div className={`rounded-[1.75rem] border border-white/10 bg-white/[.035] p-3 sm:p-4 ${className}`}>
      <div className="grid gap-3 sm:grid-cols-[0.92fr_1fr]">
        <div className="rounded-2xl p-4" style={{ background: 'linear-gradient(150deg,#2b47cf,#16226e)' }}>
          <p className="text-[11px] font-semibold text-white/80">My balance</p>
          <p className="num mt-1 text-[1.75rem] font-extrabold leading-none sm:text-3xl">$2,481.30</p>
          <p className="mt-2"><span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-semibold text-up">+$182.40</span> <span className="text-[10px] text-white/65">today</span></p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] font-bold"><span className="rounded-full bg-white py-2 text-center text-bg">Deposit</span><span className="rounded-full border border-white/25 py-2 text-center">Withdraw</span></div>
        </div>
        <div className="lp-card min-w-0 p-4">
          <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-bold"><Coin s="SOL" size={24} />SOL</span><span className="num text-sm font-bold">$172.48 <span className="text-xs font-semibold text-up">+3.19%</span></span></div>
          <LineChart className="mt-2 h-[86px] w-full" color="#26a69a" seed={5} />
          <div className="mt-1 flex justify-between text-[10px] text-muted"><span>7 days ago</span><span>Now</span></div>
        </div>
      </div>
      <div className="lp-card mt-3 p-4">
        <div className="flex items-center justify-between text-sm"><span className="flex gap-5 font-bold"><span className="border-b-2 border-brand pb-1">Hot tokens</span><span className="pb-1 text-muted">Top traders</span></span><span className="text-xs text-muted">View all</span></div>
        <ul className="mt-3 divide-y divide-white/[.06]">
          {[['SOL', 'Solana', '$172.48', '+3.19%', true], ['WIF', 'dogwifhat', '$2.41', '+11.40%', true], ['JUP', 'Jupiter', '$1.12', '−1.80%', false], ['BONK', 'Bonk', '$0.0000281', '+6.72%', true]].map(([s, n, v, c, u]) => (
            <li key={String(s)} className="flex items-center gap-3 py-2.5"><Coin s={String(s)} size={30} /><span className="flex-1 text-[13px] font-semibold leading-tight">{s}<span className="block text-[11px] font-normal text-muted">{n}</span></span><span className="num text-[13px] font-semibold">{v}</span><span className={`num w-16 text-right text-[13px] font-semibold ${u ? 'text-up' : 'text-down'}`}>{c}</span></li>))}
        </ul>
      </div>
    </div>
  );
}
