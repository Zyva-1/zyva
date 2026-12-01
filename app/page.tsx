import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Reveal, CountUp, StickyNav } from '@/components/landing/motion';
import { AlertsMock, BoardMock, Coin, HeroShot, OrdersMock, PhoneMock, TradeMock } from '@/components/landing/mocks';
import '@/components/landing/landing.css';

export const metadata: Metadata = {
  title: 'Zyva: trade crypto in one tap, follow the traders who win',
  description: 'A non-custodial trading app. Swap Solana tokens in one tap, see every fee before you confirm, and follow traders whose results come from real on-chain fills.',
  openGraph: { title: 'Zyva: trade crypto in one tap, follow the traders who win', description: 'A non-custodial trading app. Swap Solana tokens in one tap, see every fee before you confirm, and follow traders whose results come from real on-chain fills.', url: '/', siteName: 'Zyva', type: 'website', images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Zyva: follow the best traders, trade in one tap' }] },
};

const TICKER: [string, string, string, boolean][] = [
  ['SOL', '$172.48', '+3.19%', true], ['BTC', '$61,275', '+1.04%', true], ['ETH', '$3,142', '−0.62%', false], ['WIF', '$2.41', '+11.40%', true], ['JUP', '$1.12', '−1.80%', false],
  ['BONK', '$0.0000281', '+6.72%', true], ['RAY', '$4.86', '+2.15%', true], ['POPCAT', '$1.37', '+41.20%', true], ['PNUT', '$0.94', '+63.50%', true], ['USDC', '$1.00', '0.00%', true],
];
const NETWORKS: [string, string][] = [['Solana', 'SOL'], ['Ethereum', 'ETH'], ['Base', 'BASE'], ['Arbitrum', 'ARB'], ['Optimism', 'OP'], ['Polygon', 'POL'], ['BNB Chain', 'BNB'], ['Avalanche', 'AVAX'], ['Bitcoin', 'BTC'], ['Tron', 'TRX'], ['TON', 'TON'], ['Sui', 'SUI'], ['Aptos', 'APT'], ['XRP Ledger', 'XRP']];
const TIERS = [['$5 – $50', '0.50%'], ['$50 – $250', '0.40%'], ['$250 – $1,000', '0.30%'], ['$1,000 – $5,000', '0.25%'], ['$5,000 and up', '0.20%']];
const FAQ: [string, string][] = [
  ['Is Zyva custodial? Who holds my money?', 'You do. When you sign up, Zyva creates a wallet that is yours, secured by Privy. Zyva never holds your funds, and you can export your private key whenever you want.'],
  ['What does it cost?', 'There is no subscription. Zyva charges a fee on each trade, from 0.50% on small trades down to 0.20% on large ones. You see the exact amount before you confirm, and the network fee is shown separately.'],
  ['Which coins and networks can I use?', 'Trade Solana tokens, from SOL and USDC to memecoins, in one tap. You can also hold, deposit and withdraw on 14 networks, and swap between networks right inside the app.'],
  ['How do I know a trader’s results are real?', 'Every trader’s PnL is calculated from recorded on-chain fills, not from screenshots or numbers they type in. Traders can also choose to be public, followers only or fully private.'],
  ['How do limit orders and alerts work?', 'Set a limit buy, take profit or stop loss from any token, plus price, % move and market cap alerts. Zyva watches the price for you around the clock and notifies you on your phone when something happens.'],
  ['What protects my withdrawals?', 'Every withdrawal needs your 4-digit PIN and a fresh confirmation from your wallet, and risky tokens carry a safety badge before you trade them.'],
  ['Is it available on my phone?', 'Yes. Zyva works in your phone’s browser today and you can add it to your Home Screen to get push notifications like any other app.'],
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="mb-4 flex items-center gap-3 text-sm font-semibold text-slate-200"><span className="h-5 w-1 rounded-sm bg-brand" />{children}</p>;
}
function Check({ children }: { children: React.ReactNode }) {
  return <li className="flex gap-3 text-[15px] text-slate-300"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"><Icon name="check" size={12} /></span><span>{children}</span></li>;
}

export default function Landing() {
  return (
    <div className="lp relative overflow-x-clip bg-bg text-white">
      {/* ───────── NAV ───────── */}
      <StickyNav>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
          <Link href="/" aria-label="Zyva home"><Logo height={30} /></Link>
          <nav className="hidden items-center gap-8 text-sm font-medium text-muted md:flex" aria-label="Main">
            {[['Product', '#product'], ['Social', '#social'], ['Fees', '#fees'], ['Security', '#security'], ['FAQ', '#faq']].map(([l, h]) => <a key={l} href={h} className="transition hover:text-white">{l}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn-ghost !px-4 !py-2 max-sm:hidden">Sign in</Link>
            <Link href="/login" className="btn-primary !px-5 !py-2">Get started</Link>
          </div>
        </div>
      </StickyNav>

      {/* ───────── HERO ───────── */}
      <section className="relative pt-24 sm:pt-28 lg:pt-36">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-5 pb-16 sm:gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-14 lg:pb-24">
          <div className="min-w-0">
            <Reveal><p className="mb-5 flex items-center gap-3 text-sm font-semibold text-slate-200"><span className="h-5 w-1 rounded-sm bg-brand" />Social crypto trading · Non-custodial</p></Reveal>
            <Reveal delay={70}><h1 className="text-[2.45rem] font-extrabold leading-[1.06] tracking-tight sm:text-6xl lg:text-[2.9rem] xl:text-[3.1rem]">Follow the best traders.<span className="block">Trade in one tap.</span></h1></Reveal>
            <Reveal delay={140}><p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">Your wallet stays yours. Swap in one tap, see every fee before you confirm, and copy traders whose results come from real on-chain fills.</p></Reveal>
            <Reveal delay={210}>
              <Link href="/login" className="mt-8 flex max-w-xl items-center gap-2 rounded-full bg-white/[.06] p-1.5 pl-5 ring-1 ring-white/10 transition hover:ring-white/25 sm:p-2 sm:pl-6">
                <span className="min-w-0 flex-1 truncate text-[15px] text-muted">Email, Google or Apple</span>
                <span className="btn-primary shrink-0 !px-6 !py-3 text-[15px]">Get started <Icon name="arrowUR" size={15} /></span>
              </Link>
              <p className="mt-4 text-sm text-muted">No card needed. <a href="#product" className="font-semibold text-slate-200 underline-offset-4 hover:underline">See how it works</a></p>
            </Reveal>
            <Reveal delay={280}>
              <dl className="mt-9 hidden max-w-xl grid-cols-3 sm:grid gap-4 border-t border-white/[.08] pt-6">
                {[['0.20%', 'Lowest trading fee'], ['14', 'Networks supported'], ['0', 'Funds held by Zyva']].map(([v, l]) => (
                  <div key={l}><dd className="num text-2xl font-extrabold sm:text-3xl">{v}</dd><dt className="mt-1 text-xs leading-snug text-muted sm:text-[13px]">{l}</dt></div>))}
              </dl>
            </Reveal>
          </div>
          <Reveal delay={160} from="right" className="relative min-w-0">
            <HeroShot />
            <div className="absolute -bottom-[4.5rem] -left-3 hidden w-56 sm:block lg:-left-10" aria-hidden>
              <div className="rounded-2xl border border-white/10 bg-[#0c1240] p-3.5 shadow-xl shadow-black/40">
                <p className="flex items-center gap-2 text-[11px] font-semibold"><Coin s="WIF" size={20} />Take profit filled</p>
                <p className="num mt-1.5 text-xl font-extrabold text-up">+$318.40</p><p className="text-[10px] text-muted">Sold 50% at $2.41</p>
              </div>
            </div>
          </Reveal>
        </div>

        {/* ticker */}
        <div className="relative mt-14 overflow-hidden border-y border-white/[.07] bg-white/[.02] py-3.5" aria-hidden>
          <div className="lp-marquee flex w-max gap-10 whitespace-nowrap">
            {[...TICKER, ...TICKER].map(([s, p, c, u], i) => (
              <span key={i} className="flex items-center gap-2.5 text-sm"><Coin s={s} size={22} /><b>{s}</b><span className="num text-muted">{p}</span><span className={`num font-semibold ${u ? 'text-up' : 'text-down'}`}>{c}</span></span>))}
          </div>
        </div>
        <p className="mt-2 text-center text-[10px] text-muted">Illustrative prices</p>
      </section>

      {/* ───────── PROOF STRIP ───────── */}
      <section className="mx-auto max-w-7xl px-5 py-24 md:py-32">
        <div className="grid gap-px overflow-hidden rounded-3xl border border-white/[.08] bg-white/[.08] sm:grid-cols-2 lg:grid-cols-4">
          {[
            [<CountUp key="a" to={0.2} decimals={2} suffix="%" />, 'Lowest trading fee, shown before you tap'],
            [<CountUp key="b" to={14} />, 'Networks for deposits, withdrawals and swaps'],
            [<span key="c" className="num">0</span>, 'Funds held by Zyva. Your keys, your wallet'],
            [<span key="d" className="num">PIN</span>, 'Required before any money leaves your account'],
          ].map(([v, l], i) => (
            <Reveal key={i} delay={i * 90} className="bg-bg p-8 text-center"><p className="text-5xl font-extrabold tracking-tight text-white">{v}</p><p className="mx-auto mt-3 max-w-[15rem] text-sm text-muted">{l}</p></Reveal>))}
        </div>
      </section>

      {/* ───────── PRODUCT: TRADING ───────── */}
      <section id="product" className="mx-auto max-w-7xl scroll-mt-24 px-5 pb-28 md:pb-40">
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-24">
          <Reveal from="left">
            <Eyebrow>Trading</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">From idea to filled order in one tap.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">Pick a token, choose an amount, tap buy. Zyva finds the best route, builds the trade with the fee inside it, and signs it from your wallet. No pop-ups on every click.</p>
            <ul className="mt-8 space-y-4">
              <Check>Best-price routing across Solana’s liquidity, including fresh Pump.fun launches</Check>
              <Check>Preset amounts and saved slippage so a trade is one tap from any token page</Check>
              <Check>Safety checks and a risk badge on every token, with confirmed scams blocked</Check>
              <Check>Fee and price impact shown before you confirm, never after</Check>
            </ul>
          </Reveal>
          <Reveal from="right" className="relative mx-auto w-full max-w-md">
            <TradeMock className="relative" />
          </Reveal>
        </div>
      </section>

      {/* ───────── PRODUCT: SOCIAL ───────── */}
      <section id="social" className="relative scroll-mt-24 border-y border-white/[.06] bg-white/[.02] py-24 md:py-36">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 lg:grid-cols-2 lg:gap-24">
          <Reveal from="left" className="order-2 lg:order-1"><BoardMock className="mx-auto max-w-lg" /></Reveal>
          <Reveal from="right" className="order-1 lg:order-2">
            <Eyebrow>Social trading</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Real results. Not screenshots.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">Every trader on Zyva has a profile built from recorded on-chain fills: PnL, win rate and open positions. Follow the ones you trust and get told the moment they move.</p>
            <ul className="mt-8 space-y-4">
              <Check>Leaderboards by day, week and month, with wash trading filtered out</Check>
              <Check>Alerts when a trader you follow opens or closes a position</Check>
              <Check>Smart-money signals when several proven wallets buy the same token</Check>
              <Check>Your choice of public, followers only or private, with an optional trade delay</Check>
            </ul>
          </Reveal>
        </div>
      </section>

      {/* ───────── PRODUCT: ORDERS + ALERTS ───────── */}
      <section className="mx-auto max-w-7xl px-5 py-24 md:py-36">
        <Reveal className="mx-auto max-w-3xl text-center">
          <Eyebrow>Always watching</Eyebrow>
          <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Set it once. Zyva keeps watch.</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted">Limit orders, take profit and stop loss run on our servers, so they fire when you are asleep. Alerts reach your phone before you open the app.</p>
        </Reveal>
        <div className="mt-16 grid gap-6 lg:grid-cols-2">
          <Reveal className="lp-card lp-card-h p-6 md:p-8">
            <h3 className="text-xl font-bold">Limit orders, take profit, stop loss</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">Place a take profit and a stop loss together. When one triggers, the other cancels itself.</p>
            <OrdersMock className="mt-6 !shadow-none" />
          </Reveal>
          <Reveal delay={120} className="lp-card lp-card-h p-6 md:p-8">
            <h3 className="text-xl font-bold">Alerts that find you</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">Price, % move and market cap alerts, plus trade, deposit and trader updates, as push notifications on your phone or desktop.</p>
            <div className="mt-6 rounded-2xl border border-white/[.06] bg-bg/60 p-4"><AlertsMock /></div>
          </Reveal>
        </div>
      </section>

      {/* ───────── MULTI-CHAIN ───────── */}
      <section className="relative overflow-hidden border-y border-white/[.06] py-24 md:py-36">
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 lg:grid-cols-[1.05fr_1fr] lg:gap-20">
          <Reveal from="left">
            <Eyebrow>One account, every chain</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">One login. A wallet on every network that matters.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">Sign up with your email and get addresses on Solana, the Ethereum networks, Bitcoin, Tron and more. Deposit what you hold, swap between networks inside the app, and withdraw to any address.</p>
            <ul className="mt-8 space-y-4">
              <Check>Search any major coin and deposit it on the network you choose</Check>
              <Check>Swap across networks without leaving Zyva, with the fee quoted up front</Check>
              <Check>Withdraw USDT or USDC straight to an Ethereum-network address from your Solana balance</Check>
            </ul>
          </Reveal>
          <Reveal from="right">
            <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
              {NETWORKS.map(([n, sym]) => (
                <span key={n} className="lp-card flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold">
                  {sym === 'BASE'
                    ? <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#0052ff" /><path d="M12 19.2a7.2 7.2 0 1 0-7.15-8.1h9.5v1.8h-9.5A7.2 7.2 0 0 0 12 19.2z" fill="#fff" /></svg>
                    : <Coin s={sym} size={24} />}{n}
                </span>))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ───────── MOBILE ───────── */}
      <section className="mx-auto max-w-7xl px-5 py-24 md:py-36">
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-24">
          <Reveal from="left">
            <Eyebrow>On your phone</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Fast on desktop. Just as fast in your pocket.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">Zyva is built phone-first. Add it to your Home Screen and it opens like an app, with push notifications for every trade, deposit and alert.</p>
            <div className="mt-9 grid max-w-md grid-cols-2 gap-4">
              {[['Add to Home Screen', 'No app store, no waiting'], ['Push alerts', 'Trades, deposits, traders'], ['Hide balances', 'One tap, for public places'], ['Face or fingerprint', 'Confirm with your device']].map(([t, d], i) => (
                <Reveal key={t} delay={i * 80} className="lp-card p-4"><p className="text-sm font-bold">{t}</p><p className="mt-1 text-xs text-muted">{d}</p></Reveal>))}
            </div>
          </Reveal>
          <Reveal from="right" className="relative flex justify-center">
            <PhoneMock />
            <div className="absolute bottom-24 left-0 hidden w-52 lg:block" aria-hidden><AlertsMock className="[&>*:nth-child(n+2)]:hidden" /></div>
          </Reveal>
        </div>
      </section>

      {/* ───────── HOW IT WORKS ───────── */}
      <section className="border-y border-white/[.06] bg-white/[.02] py-24 md:py-32">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center"><Eyebrow>Get going</Eyebrow><h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Trading in three steps.</h2></Reveal>
          <div className="relative mt-16 grid gap-6 md:grid-cols-3">
            {[
              ['01', 'Create your account', 'Use email, Google or Apple. Your wallet is created for you in seconds, and you keep the keys.'],
              ['02', 'Add funds', 'Deposit crypto from any wallet or exchange, on the network you choose. Fiat on-ramps are not part of Zyva.'],
              ['03', 'Trade and follow', 'Buy in one tap, set your take profit and stop loss, and follow the traders worth watching.'],
            ].map(([n, t, d], i) => (
              <Reveal key={n} delay={i * 120} className="lp-card lp-card-h relative p-7">
                <span className="num flex h-16 w-16 items-center justify-center rounded-2xl border border-brand/30 bg-bg text-xl font-extrabold text-brand">{n}</span>
                <h3 className="mt-6 text-xl font-bold">{t}</h3><p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
              </Reveal>))}
          </div>
        </div>
      </section>

      {/* ───────── FEES ───────── */}
      <section id="fees" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-24 md:py-36">
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-24">
          <Reveal from="left">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Simple fees. The bigger you trade, the less you pay.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">No subscription, no hidden spread. One fee per trade, taken inside the same transaction, and shown to you before you confirm. Network fees go to the network, not to us.</p>
            <ul className="mt-8 space-y-4"><Check>Fee tier is picked from the size of each trade</Check><Check>Every fee is recorded and reconciled against the chain</Check></ul>
          </Reveal>
          <Reveal from="right" className="lp-card overflow-hidden">
            <div className="grid grid-cols-[1fr_auto] border-b border-white/[.08] bg-white/[.03] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-muted"><span>Trade size</span><span>Zyva fee</span></div>
            {TIERS.map(([r, f], i) => (
              <div key={r} className="grid grid-cols-[1fr_auto] items-center gap-4 border-b border-white/[.06] px-6 py-4 last:border-0">
                <span className="text-[15px] font-semibold">{r}</span>
                <span className="flex items-center gap-4"><span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-white/[.08] sm:block"><span className="lp-bar block h-full rounded-full bg-brand" style={{ width: `${100 - i * 18}%`, ['--d' as any]: `${200 + i * 150}ms` }} /></span><span className="num w-14 text-right text-lg font-extrabold">{f}</span></span>
              </div>))}
          </Reveal>
        </div>
      </section>

      {/* ───────── SECURITY ───────── */}
      <section id="security" className="relative scroll-mt-24 border-y border-white/[.06] py-24 md:py-36">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="mx-auto max-w-3xl text-center">
            <Eyebrow>Security</Eyebrow>
            <h2 className="text-4xl font-extrabold leading-[1.08] tracking-tight md:text-5xl">Built so that your funds stay yours.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">Fast should never mean careless. These protections are on for every account by default.</p>
          </Reveal>
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {([
              ['wallet', 'Non-custodial wallets', 'Keys are split and sealed by the wallet provider. Zyva only holds permission to request trades, never your full key.'],
              ['lock', 'Withdrawal protection', 'Every withdrawal needs your 4-digit PIN and a fresh confirmation from your wallet. Too many wrong PIN tries locks it.'],
              ['shield', 'Token safety checks', 'Mint and freeze authority, holder concentration, honeypot and liquidity checks run before you can trade.'],
              ['copy', 'Your key, any time', 'Export your private key whenever you want. Export needs extra confirmation and sends you an email.'],
              ['eyeOff', 'Privacy controls', 'Choose who sees your profile and trades, hide balances in one tap, and delay your trades from followers.'],
              ['alert', 'Kill switches', 'We can pause trading or a single token instantly if something looks wrong, to protect you.'],
            ] as [IconName, string, string][]).map(([ic, t, d], i) => (
              <Reveal key={t} delay={(i % 3) * 90} className="lp-card lp-card-h p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10 text-brand"><Icon name={ic} size={20} /></span>
                <h3 className="mt-5 text-lg font-bold">{t}</h3><p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
              </Reveal>))}
          </div>
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-5 py-24 md:py-32">
        <Reveal className="text-center"><Eyebrow>FAQ</Eyebrow><h2 className="text-4xl font-extrabold tracking-tight md:text-5xl">Questions, answered.</h2></Reveal>
        <div className="mt-12 space-y-3">
          {FAQ.map(([q, a], i) => (
            <Reveal key={q} delay={i * 50}>
              <details className="lp-faq lp-card group px-6 py-5">
                <summary className="flex items-center justify-between gap-4 text-left text-base font-semibold md:text-lg">{q}<span className="lp-plus flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-lg leading-none text-brand">+</span></summary>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">{a}</p>
              </details>
            </Reveal>))}
        </div>
      </section>

      {/* ───────── FINAL CTA ───────── */}
      <section className="px-5 pb-24">
        <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] border border border-brand/25 px-6 py-16 text-center md:py-28">
          <div className="absolute inset-0 bg-[#16226e]" aria-hidden />
          <div className="relative">
            <h2 className="mx-auto max-w-3xl text-4xl font-extrabold leading-[1.06] tracking-tight md:text-6xl">Your next trade is one tap away.</h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-white/75">Create your account in under a minute. Your wallet, your keys, your call.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3"><Link href="/login" className="btn-primary !px-9 !py-4 text-base">Get started</Link><a href="#product" className="btn-ghost !px-9 !py-4 text-base">Take another look</a></div>
          </div>
        </Reveal>
      </section>

      {/* ───────── FOOTER ───────── */}
      <footer className="border-t border-white/[.07] px-5 pb-10 pt-14">
        <div className="mx-auto grid max-w-7xl gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div><Logo height={28} /><p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">Social crypto trading. Non-custodial, fast, and honest about every fee.</p>
            <div className="mt-5 flex gap-3">
              <a href="https://x.com/tradewithzyva" target="_blank" rel="noopener noreferrer" aria-label="Zyva on X" className="grid h-11 w-11 place-items-center rounded-xl border border-white/15 bg-white/[.04] transition hover:bg-white/10">
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
              </a>
              <a href="https://t.me/+KKJcnt-ntnwwMzE0" target="_blank" rel="noopener noreferrer" aria-label="Zyva on Telegram" className="grid h-11 w-11 place-items-center rounded-xl border border-white/15 bg-white/[.04] transition hover:bg-white/10">
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white" aria-hidden="true"><path d="M21.94 3.6a1.1 1.1 0 0 0-1.13-.18L2.9 10.33c-.9.35-.89 1.62.02 1.95l4.6 1.64 1.78 5.62c.2.64 1 .85 1.5.4l2.55-2.33 4.6 3.4c.58.43 1.4.11 1.55-.6l3.2-15.6a1.1 1.1 0 0 0-.76-1.21zM9.6 13.9l8.4-5.2-6.5 6.5-.3 2.8-1.6-4.1z" /></svg>
              </a>
            </div></div>
          {[['Product', [['Trading', '#product'], ['Social', '#social'], ['Fees', '#fees'], ['Security', '#security']]], ['Get started', [['Sign in', '/login'], ['Create account', '/login'], ['Trending tokens', '/trending']]], ['Company', [['Support', '/support'], ['Terms', '/terms'], ['Privacy', '/privacy']]]].map(([h, ls]) => (
            <div key={String(h)}><p className="text-sm font-bold">{String(h)}</p><ul className="mt-4 space-y-2.5 text-sm text-muted">{(ls as string[][]).map(([l, href]) => <li key={l}>{href.startsWith('/') ? <Link href={href} className="transition hover:text-white">{l}</Link> : <a href={href} className="transition hover:text-white">{l}</a>}</li>)}</ul></div>))}
        </div>
        <div className="mx-auto mt-12 flex max-w-7xl flex-col gap-3 border-t border-white/[.06] pt-6 text-xs text-muted md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} Zyva. All rights reserved.</p>
          <p className="max-w-xl">Crypto trading is risky and you can lose all of your funds. Past results do not predict future ones. Nothing here is financial advice.</p>
        </div>
      </footer>
    </div>
  );
}
