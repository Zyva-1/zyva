'use client';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { Avatar } from '@/components/ui/Avatar';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/client/auth';
import { Spinner } from '@/components/ui/bits';
import { PrivacyPrompt } from '@/components/PrivacyPrompt';
import { PinSetup } from '@/components/PinSetup';
import { PinPromptHost } from '@/components/wallet/PinPrompt';
import { PushPrompt } from '@/components/PushPrompt';
import { TradingSetup } from '@/components/TradingSetup';
import { WalletSetup } from '@/components/WalletSetup';
import { HeaderSearch } from '@/components/HeaderSearch';
import { NotificationBell } from '@/components/NotificationBell';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { Realtime, Toasts } from '@/components/Realtime';
import { WalletSheet } from '@/components/wallet/WalletSheet';
import { SwapSheet } from '@/components/trade/SwapSheet';
import { Icon, type IconName } from '@/components/ui/Icon';

const NAV: { href: string; label: string; icon: IconName; mobile: boolean }[] = [
  { href: '/home', label: 'Home', icon: 'home', mobile: true },
  { href: '/trending', label: 'Trending', icon: 'trending', mobile: false },
  { href: '/trade', label: 'Swap', icon: 'swap', mobile: false },
  { href: '/perps', label: 'Perps', icon: 'trending', mobile: false },
  { href: '/watchlist', label: 'Watchlist', icon: 'star', mobile: false },
  { href: '/social', label: 'Social', icon: 'users', mobile: true },
  { href: '/leaderboard', label: 'Ranks', icon: 'crown', mobile: false },
  { href: '/rewards', label: 'Invite', icon: 'gift', mobile: false },
  { href: '/profile', label: 'Profile', icon: 'user', mobile: true },
];

/** Pages where the search bar shows on phones. Everywhere else it is hidden on mobile to keep the header clean (desktop always shows it). */
const SEARCH_ON_MOBILE = ['/home', '/trade', '/trending', '/watchlist'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const path = usePathname();
  const showSearch = SEARCH_ON_MOBILE.some((r) => path === r || path.startsWith(r + '/'));
  const router = useRouter();
  const [q, setQ] = useState('');
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [path]);

  // Token pages and public profiles are shareable: viewable signed-out (trading / following prompts a login).
  const publicView = path.startsWith('/trade/') || path.startsWith('/u/');
  useEffect(() => { if (!loading && !me && !publicView) router.replace(`/login?next=${encodeURIComponent(path)}`); }, [loading, me, path, router, publicView]);

  if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner className="h-6 w-6" /></div>;
  if (!me && publicView) {
    return (
      <div className="min-h-screen">
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <Link href="/" className="text-lg font-extrabold"><Logo height={30} /></Link>
          <Link href={`/login?next=${encodeURIComponent(path)}`} className="btn-primary">Sign in</Link>
        </header>
        <main className="mx-auto w-full max-w-6xl p-4">{children}</main>
      </div>
    );
  }
  if (!me) return <div className="flex min-h-screen items-center justify-center"><Spinner className="h-6 w-6" /></div>;
  const active = (h: string) => path === h || path.startsWith(h + '/');

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    if (!v) return;
    router.push(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) ? `/trade?mint=${v}` : `/trade?q=${encodeURIComponent(v)}`);
    setQ('');
  };

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-[76px] shrink-0 flex-col items-center overflow-y-auto border-r border-white/[.06] bg-bg/60 p-3 backdrop-blur-xl md:flex xl:w-56 xl:items-stretch xl:p-4">
        <Link href="/home" aria-label="Zyva home" className="mb-6 text-2xl font-extrabold tracking-tight text-white"><Logo height={44} className="hidden xl:block" /><img src="/icon-192.png" alt="Zyva" width={40} height={40} className="h-10 w-10 rounded-xl xl:hidden" /></Link>
        <nav className="flex w-full flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} title={n.label} aria-label={n.label} className={`flex items-center justify-center gap-3 rounded-full px-0 py-3 text-sm font-semibold xl:justify-start xl:px-4 xl:py-2.5 ${active(n.href) ? 'bg-white/[.09] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.08)]' : 'text-muted hover:bg-white/[.05] hover:text-white'}`}>
              <Icon name={n.icon} size={19} /><span className="hidden xl:inline">{n.label}</span>
            </Link>
          ))}
        </nav>
        <Link href={`/u/${me.handle}`} title={`@${me.handle}`} className="mb-1 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-panel2 hover:text-white xl:justify-start"><Avatar handle={me.handle} size={26} /><span className="hidden truncate xl:inline">@{me.handle}</span></Link>
        <Link href="/settings" title="Settings" className="rounded-xl px-3 py-2 text-sm text-muted hover:bg-panel2 hover:text-white"><span className="xl:hidden"><Icon name="settings" size={19} /></span><span className="hidden xl:inline">Settings</span></Link>
      </aside>

      <div className="min-w-0 flex-1 pb-24 md:pb-0">
        <AnnouncementBanner />
        <PushPrompt />
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/[.06] bg-bg/70 px-4 py-3 backdrop-blur-xl">
          <Link href={`/u/${me.handle}`} aria-label="My profile" className="md:hidden"><Avatar handle={me.handle} size={44} /></Link>
          <HeaderSearch className={`flex-1 ${showSearch ? '' : 'hidden md:block'}`} />
          {!showSearch && <div className="flex-1 md:hidden" />}
          <NotificationBell />
          <button onClick={() => setMore(!more)} aria-expanded={more} aria-label="Menu" className="btn-ghost !h-11 !w-11 !p-0 md:hidden"><Icon name="menu" size={20} /></button>
        </header>
        <main className={`mx-auto w-full min-w-0 space-y-4 p-4 ${path === '/home' ? 'lg:max-w-none lg:px-4' : 'max-w-6xl md:p-6'}`}><WalletSetup /><TradingSetup compact />{children}</main>
      </div>
      <PrivacyPrompt />
      <PinSetup />
      <PinPromptHost />
      <Realtime />
      <Toasts />
      <WalletSheet />
      <SwapSheet />

      {more && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-label="More">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/10 bg-panel p-4 pb-28">
            <p className="mb-2 px-2 text-xs font-medium text-muted">@{me.handle}</p>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {([['/perps', 'trending', 'Perps'], ['/trending', 'trending', 'Trending'], ['/leaderboard', 'crown', 'Ranks'], ['/watchlist', 'star', 'Watchlist'], ['/rewards', 'gift', 'Invite'], ['/orders', 'swap', 'Orders'], ['/alerts', 'bell', 'Alerts'], ['/transactions', 'clock', 'Transactions'], ['/settings', 'settings', 'Settings']] as [string, IconName, string][]).map(([h, i, l]) => (
                <Link key={h} href={h} className="tile flex flex-col items-center gap-2 py-4 hover:bg-white/[.08]"><Icon name={i} size={22} />{l}</Link>))}
            </div>
          </div>
        </div>
      )}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-[55] border-t border-white/10 pb-[env(safe-area-inset-bottom)] md:hidden" style={{ backgroundColor: '#070b26' }}>
        <div className="grid grid-cols-5 items-center px-2 py-2">
          {([['/home', 'Home', 'home'], ['/trade', 'Swap', 'swap'], ['/perps', 'Perps', 'trending'], ['/social', 'Social', 'users'], ['/profile', 'Profile', 'user']] as [string, string, IconName][]).map(([h, l, i]) => (
            <Link key={h} href={h} aria-current={active(h) ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold leading-none transition ${active(h) ? 'bg-brand text-bg' : 'text-muted'}`}>
              <Icon name={i} size={20} />{l}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
