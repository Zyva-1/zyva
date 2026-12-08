'use client';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { fmtUsd, short, timeAgo } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton, Spinner } from '@/components/ui/bits';

const TABS = ['Overview', 'Activity', 'Referrals', 'Transactions', 'Earnings', 'Users', 'Orders', 'Withdrawals', 'Smart wallets', 'Kill switches', 'Fees', 'Announcements', 'Audit'] as const;
type Tab = (typeof TABS)[number];

export function AdminPanel() {
  const { me } = useAuth();
  const [tab, setTab] = useState<Tab>('Overview');
  const [openWho, setOpenWho] = useState<string | null>(null);
  if (!me || (me.role !== 'admin' && me.role !== 'support')) return <Empty title="Not found" hint="This page doesn't exist." href="/home" cta="Home" />;
  const isAdmin = me.role === 'admin';
  const tabs = TABS.filter((t) => isAdmin || !['Audit'].includes(t));
  return (
    <OpenUser.Provider value={setOpenWho}>
    <div className="w-full min-w-0 max-w-full space-y-4 [&_.card]:max-w-full [&_.grid>*]:min-w-0">
      <div className="flex items-center justify-between"><h1 className="text-xl font-bold">Admin <span className="ml-2 rounded-full bg-brand/20 px-2 py-0.5 text-xs">{me.role}</span></h1></div>
      {/* Phone: one picker that shows every section (a sideways-scrolling strip hides most of them). Larger screens keep the tab row. */}
      <div className="md:hidden">
        <label className="mb-1 block text-xs text-muted">Section</label>
        <select className="input w-full font-semibold" value={tab} onChange={(e) => setTab(e.target.value as Tab)} aria-label="Admin section">
          {tabs.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="hidden flex-wrap gap-1 md:flex">
        {tabs.map((t) => <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm ${tab === t ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted hover:text-white'}`}>{t}</button>)}
      </div>
      {tab === 'Overview' && <Overview />}
      {tab === 'Activity' && <Activity />}
      {tab === 'Referrals' && <Referrals isAdmin={isAdmin} />}
      {tab === 'Transactions' && <Transactions />}
      {tab === 'Earnings' && <Earnings />}
      {tab === 'Users' && <Users isAdmin={isAdmin} />}
      {tab === 'Orders' && <Orders />}
      {tab === 'Withdrawals' && <Withdrawals isAdmin={isAdmin} />}
      {tab === 'Smart wallets' && <SmartWallets isAdmin={isAdmin} />}
      {tab === 'Kill switches' && <KillSwitches isAdmin={isAdmin} />}
      {tab === 'Fees' && <Fees isAdmin={isAdmin} />}
      {tab === 'Announcements' && <Announcements isAdmin={isAdmin} />}
      {tab === 'Audit' && <Audit />}
      {openWho && <UserDrawer who={openWho} onClose={() => setOpenWho(null)} isAdmin={isAdmin} />}
    </div>
    </OpenUser.Provider>
  );
}

const Stat = ({ k, v, warn }: { k: string; v: string | number; warn?: boolean }) => (
  <div className="card p-4"><p className="text-xs text-muted">{k}</p><p className={`num mt-1 text-xl font-bold ${warn ? 'text-down' : ''}`}>{v}</p></div>
);
/** Desktop: a normal table. Phone: every row becomes a small card, with each value labelled by its column name, so nothing hides behind a sideways scroll. */
const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    ref.current?.querySelectorAll('tbody tr').forEach((tr) => Array.from(tr.children).forEach((td, i) => td.setAttribute('data-label', head[i] ?? '')));
  });
  return (
    <div className="card max-w-full overflow-x-auto"><table ref={ref} className="mtable w-full text-left text-sm"><thead className="text-xs text-muted"><tr>{head.map((h, i) => <th key={`${h}${i}`} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{children}</tbody></table></div>
  );
};
const reasonPrompt = (what: string) => { const r = window.prompt(`Reason for: ${what}`); return r && r.trim().length >= 3 ? r.trim() : null; };

const PERIODS = [[1, '24 hours'], [7, '7 days'], [30, '30 days'], [0, 'All time']] as const;
function Overview() {
  const [days, setDays] = useState(1);
  const label = days === 1 ? '24h' : days === 7 ? '7d' : days === 30 ? '30d' : 'all time';
  const q = useQuery({ queryKey: ['admin', 'stats', days], queryFn: () => api<any>(`/admin/stats?days=${days}`), refetchInterval: 15_000, placeholderData: (prev: any) => prev });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data;
  const byStatus = Object.fromEntries(d.orders24h.map((o: any) => [o.status, Number(o.n)]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted">Show</span>{PERIODS.map(([v, l]) => <button key={v} onClick={() => setDays(v)} className={`rounded-xl px-3 py-1.5 text-sm ${days === v ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted hover:text-white'}`}>{l}</button>)}</div>
      <Analytics />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat k="Users" v={d.users.total} /><Stat k={`New (${label})`} v={d.users.new24h} />
        <Stat k={`Volume (${label})`} v={fmtUsd(d.volume.volume24h)} /><Stat k={`Fees earned (${label})`} v={fmtUsd(d.volume.fees24h)} />
        <Stat k={`Fills (${label})`} v={d.volume.fills24h} /><Stat k="Open orders" v={d.openOrders} warn={Number(d.openOrders) > 20} />
        <Stat k={`Failed/rejected (${label})`} v={d.failedOrders24h} warn={Number(d.failedOrders24h) > 10} /><Stat k="Suspended users" v={d.users.suspended} />
        <Stat k="Withdrawals waiting" v={d.withdrawals.waiting} /><Stat k="Withdrawals in flight" v={d.withdrawals.inflight} />
        <Stat k="Swaps in flight" v={d.swaps?.inflight ?? 0} /><Stat k="Swaps stuck (2h+)" v={d.swaps?.stuck ?? 0} warn={Number(d.swaps?.stuck) > 0} />
        <Stat k={`Swaps failed (${label})`} v={d.swaps?.failed24h ?? 0} warn={Number(d.swaps?.failed24h) > 3} />
        <Stat k="Deposits pending" v={d.deposits.pending} /><Stat k="Unsupported deposits" v={d.deposits.unsupported} warn={Number(d.deposits.unsupported) > 0} />
      </div>
      <p className="text-xs text-muted">Orders ({label}): {Object.entries(byStatus).map(([k, v]) => `${k} ${v}`).join(' · ') || 'none'}</p>
      <Table head={['Day', 'Trades', 'Volume', 'Fees']}>
        {d.daily.map((r: any) => <tr key={r.day}><td className="px-3 py-2">{String(r.day).slice(0, 10)}</td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
      </Table>
    </div>
  );
}

/** Click any @name in the admin area to open that person's full record. */
const OpenUser = createContext<(who: string) => void>(() => undefined);
const UserLink = ({ handle }: { handle: string }) => {
  const open = useContext(OpenUser);
  return <button type="button" onClick={(e) => { e.stopPropagation(); open(handle); }} className="text-left underline decoration-white/20 underline-offset-2 hover:decoration-white">@{handle}</button>;
};

const HISTORY_TYPES = [['', 'Everything'], ['trade', 'Trades'], ['swap', 'Swaps'], ['perp', 'Perps'], ['deposit', 'Deposits'], ['withdrawal', 'Withdrawals'], ['signup', 'Sign-up']] as const;

/** A person's whole record: who they are, what they can be changed to, and every single thing they have done. */
function UserCard({ who, isAdmin }: { who: string; isAdmin: boolean }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ['admin', 'user', who], queryFn: () => api<any>(`/admin/users/${encodeURIComponent(who)}`), enabled: !!who });
  const uid: string | undefined = detail.data?.user?.id;
  const [type, setType] = useState('');
  const [limit, setLimit] = useState(50);
  useEffect(() => { setType(''); setLimit(50); }, [who]);
  const hist = useQuery({
    queryKey: ['admin', 'user-history', uid, type, limit],
    queryFn: () => api<{ items: any[] }>(`/admin/activity?user=${uid}&type=${type}&limit=${limit}`),
    enabled: !!uid, placeholderData: (p) => p,
  });
  const patch = useMutation({
    mutationFn: (b: any) => api(`/admin/users/${uid}`, { method: 'PATCH', body: JSON.stringify(b) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
  const act = (b: any, label: string) => { const reason = reasonPrompt(label); if (reason) patch.mutate({ ...b, reason }); };
  if (detail.isLoading) return <Skeleton className="h-64" />;
  if (detail.error || !detail.data) return <ErrorNote error={detail.error ?? new Error('User not found')} />;
  const d = detail.data, items = hist.data?.items ?? [];
  const bad = (st: string) => /fail|reject|error|cancel/i.test(st);
  return (
    <div className="card space-y-4 p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-bold">@{d.user.handle}</p>
          <p className="break-all text-muted">{d.user.email ?? 'no email'}</p>
          <p className="num break-all text-xs text-muted">{d.user.wallet ?? 'no wallet'}</p>
          <p className="mt-1 text-xs text-muted">Joined {new Date(d.user.created_at).toLocaleString()} · role {d.user.role}</p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs ${d.user.status === 'active' ? 'bg-up/15 text-up' : 'bg-down/15 text-down'}`}>{d.user.status}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat k="Trade volume" v={fmtUsd(d.stats.volume)} /><Stat k="Fees paid" v={fmtUsd(d.stats.fees)} /><Stat k="Trades" v={d.stats.trades} />
      </div>
      {d.user.suspended_reason && <p className="text-down">Suspended: {d.user.suspended_reason}</p>}
      <div className="flex flex-wrap gap-2">
        {d.user.status === 'active'
          ? <button className="btn-down" onClick={() => act({ status: 'suspended' }, 'suspend user')}>Suspend</button>
          : <button className="btn-up" onClick={() => act({ status: 'active' }, 'reinstate user')}>Reinstate</button>}
        {isAdmin && (['user', 'support', 'admin'] as const).filter((r) => r !== d.user.role).map((r) =>
          <button key={r} className="btn-ghost" onClick={() => act({ role: r }, `make ${r}`)}>Make {r}</button>)}
      </div>
      <ErrorNote error={patch.error} />
      <p className="text-xs text-muted">Referral: {d.invitedBy ? `invited by @${d.invitedBy}` : 'joined directly'} · invited {d.referral?.invited ?? 0} · owed {fmtUsd(d.referral?.owed ?? 0)} · paid {fmtUsd(d.referral?.paid ?? 0)}</p>
      <Section title="Withdrawal destinations" rows={d.withdrawals.map((w: any) => `${w.asset} ${fmtUsd(w.usd_value)} → ${w.to_address} · ${w.status}`)} />
      <div>
        <p className="mb-2 text-xs font-medium text-muted">Everything this user has done</p>
        <div className="mb-2 flex flex-wrap gap-1">
          {HISTORY_TYPES.map(([v, l]) => <button key={v} onClick={() => { setType(v); setLimit(50); }} className={`rounded-xl px-3 py-1.5 text-xs ${type === v ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted hover:text-white'}`}>{l}</button>)}
        </div>
        {hist.isLoading ? <Skeleton className="h-32" /> : (
          <Table head={['When', 'Type', 'What', 'Asset', 'USD', 'Fee', 'Status', 'Tx']}>
            {items.map((r: any, i: number) => (
              <tr key={`${r.type}:${r.at}:${i}`} className={bad(r.status) ? 'bg-down/5' : ''}>
                <td className="px-3 py-2 text-muted" title={timeAgo(r.at)}>{new Date(r.at).toLocaleString()}</td><td className="px-3 py-2 capitalize">{r.type}</td><td className="px-3 py-2">{r.label}</td>
                <td className="px-3 py-2">{r.asset ?? '—'}</td><td className="px-3 py-2 num">{r.usd != null ? fmtUsd(r.usd) : '—'}</td><td className="px-3 py-2 num">{r.fee != null ? fmtUsd(r.fee) : '—'}</td>
                <td className={`px-3 py-2 ${bad(r.status) ? 'text-down' : ''}`}>{r.status}</td>
                <td className="px-3 py-2 num">{r.ref ? <a className="underline" href={`https://solscan.io/tx/${r.ref}`} target="_blank" rel="noopener noreferrer">{short(r.ref)}</a> : '—'}</td></tr>))}
          </Table>)}
        {hist.data && items.length === 0 && <p className="py-4 text-center text-xs text-muted">Nothing here yet.</p>}
        {items.length >= limit && limit < 500 && <button className="btn-ghost mt-2 w-full" onClick={() => setLimit((l) => Math.min(500, l + 100))}>Show more</button>}
        {items.length >= 500 && <p className="mt-2 text-center text-xs text-muted">Showing the latest 500.</p>}
      </div>
    </div>
  );
}

/** The panel that slides in when any @name is clicked. */
function UserDrawer({ who, onClose, isAdmin }: { who: string; onClose: () => void; isAdmin: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-black/70 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="User record">
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-[#070b26] p-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold text-muted">User record</p><button className="btn-ghost" onClick={onClose}>Close</button></div>
        <UserCard who={who} isAdmin={isAdmin} />
      </div>
    </div>
  );
}

function Users({ isAdmin }: { isAdmin: boolean }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['admin', 'users', q], queryFn: () => api<any>(`/admin/users?q=${encodeURIComponent(q)}`) });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <input className="input" placeholder="Search handle, email, wallet or user id" value={q} onChange={(e) => setQ(e.target.value)} />
        {list.isLoading ? <Skeleton className="h-40" /> : (
          <Table head={['Handle', 'Status', 'Role', 'Trades', 'Joined']}>
            {list.data?.items.map((u: any) => (
              <tr key={u.id} onClick={() => setSel(u.id)} className={`cursor-pointer hover:bg-panel2 ${sel === u.id ? 'bg-panel2' : ''}`}>
                <td className="px-3 py-2">@{u.handle}</td><td className={`px-3 py-2 ${u.status === 'suspended' ? 'text-down' : ''}`}>{u.status}</td>
                <td className="px-3 py-2">{u.role}</td><td className="px-3 py-2 num">{u.trades}</td><td className="px-3 py-2 text-muted">{timeAgo(u.created_at)}</td>
              </tr>))}
          </Table>)}
      </div>
      <div>{!sel ? <Empty title="Select a user" hint="See everything they have done and take action." /> : <UserCard who={sel} isAdmin={isAdmin} />}</div>
    </div>
  );
}
const Section = ({ title, rows }: { title: string; rows: string[] }) => (
  <div><p className="mb-1 text-xs font-medium text-muted">{title}</p>{rows.length ? <ul className="space-y-0.5 text-xs">{rows.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="text-xs text-muted">None</p>}</div>
);

function Orders() {
  const [status, setStatus] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['admin', 'orders', status], queryFn: () => api<any>(`/admin/orders${status ? `?status=${status}` : ''}`), refetchInterval: 10_000 });
  const detail = useQuery({ queryKey: ['admin', 'order', sel], queryFn: () => api<any>(`/admin/orders/${sel}`), enabled: !!sel });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>{['quoted', 'submitted', 'confirmed', 'finalized', 'rejected', 'failed', 'expired'].map((s) => <option key={s}>{s}</option>)}</select>
        {list.isLoading ? <Skeleton className="h-40" /> : (
          <Table head={['User', 'Side', 'Status', 'USD', 'Fee', 'Age']}>
            {list.data?.items.map((o: any) => (
              <tr key={o.id} onClick={() => setSel(o.id)} className="cursor-pointer hover:bg-panel2">
                <td className="px-3 py-2"><UserLink handle={o.handle} /></td><td className="px-3 py-2">{o.side}</td>
                <td className={`px-3 py-2 ${['failed', 'rejected'].includes(o.status) ? 'text-down' : ''}`}>{o.status}</td>
                <td className="px-3 py-2 num">{fmtUsd(o.notional_usd)}</td><td className="px-3 py-2 num">{fmtUsd(o.fee_usd)}</td><td className="px-3 py-2 text-muted">{timeAgo(o.created_at)}</td>
              </tr>))}
          </Table>)}
      </div>
      <div>
        {!sel ? <Empty title="Select an order" hint="See its full state history, fee breakdown and on-chain hash." /> : detail.isLoading ? <Skeleton className="h-64" /> : detail.data && (
          <div className="card space-y-3 p-4 text-sm">
            <p className="font-semibold">@{detail.data.order.handle} · {detail.data.order.side} · {detail.data.order.status}</p>
            <p className="text-xs text-muted">Fee {detail.data.order.fee_bps / 100}% ({detail.data.order.fee_tier}, schedule v{detail.data.order.fee_schedule_version}) = {fmtUsd(detail.data.order.fee_usd)} on {fmtUsd(detail.data.order.notional_usd)}</p>
            {detail.data.order.tx_hash && <a className="break-all text-xs text-brand underline" href={`https://solscan.io/tx/${detail.data.order.tx_hash}`} target="_blank" rel="noreferrer">{detail.data.order.tx_hash}</a>}
            {detail.data.order.error_code && <p className="text-down">{detail.data.order.error_code}: {detail.data.order.error_detail}</p>}
            <Section title="History" rows={detail.data.transitions.map((t: any) => `${t.from_status ?? '—'} → ${t.to_status}${t.note ? ' (' + t.note + ')' : ''} · ${new Date(t.at).toLocaleTimeString()}`)} />
            {detail.data.fill && <p className="text-xs text-muted">Filled at {fmtUsd(detail.data.fill.price_usd)} · gas {fmtUsd(detail.data.fill.gas_usd)}</p>}
          </div>)}
      </div>
    </div>
  );
}

function Transactions() {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const list = useQuery({ queryKey: ['admin', 'tx', type, status, term], queryFn: () => api<any>(`/admin/transactions?type=${type}&status=${status}&q=${encodeURIComponent(term)}`), refetchInterval: 10_000 });
  const bad = (s: string) => ['failed', 'cancelled', 'expired', 'rejected'].includes(s);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select className="input max-w-[170px]" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option><option value="trade">Trades</option><option value="deposit">Deposits</option><option value="withdrawal">Withdrawals</option></select>
        <select className="input max-w-[170px]" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option>{['pending', 'submitted', 'confirmed', 'completed', 'filled', 'failed', 'held', 'cancelled'].map((s) => <option key={s}>{s}</option>)}</select>
        <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}><input className="input min-w-[180px] flex-1" placeholder="Search a handle or paste a transaction hash" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn-ghost !px-4 text-sm">Search</button></form>
      </div>
      <ErrorNote error={list.error} />
      <Table head={['Time', 'Type', 'User', 'Detail', 'USD', 'Fee', 'Status', 'Tx']}>
        {list.data?.items.map((r: any) => (
          <tr key={`${r.type}:${r.id}`} className={bad(r.status) ? 'bg-down/5' : ''}>
            <td className="px-3 py-2 text-muted" title={new Date(r.at).toLocaleString()}>{timeAgo(r.at)}</td><td className="px-3 py-2 capitalize">{r.type}</td><td className="px-3 py-2"><UserLink handle={r.handle} /></td>
            <td className="px-3 py-2">{r.detail}</td><td className="px-3 py-2 num">{r.usd != null ? fmtUsd(r.usd) : '—'}</td><td className="px-3 py-2 num">{r.fee_usd != null ? fmtUsd(r.fee_usd) : '—'}</td>
            <td className={`px-3 py-2 ${bad(r.status) ? 'text-down' : ''}`}>{r.status}{r.error ? ` · ${r.error}` : ''}</td>
            <td className="px-3 py-2 num">{r.tx_hash ? <a className="underline" href={`https://solscan.io/tx/${r.tx_hash}`} target="_blank" rel="noopener noreferrer">{short(r.tx_hash)}</a> : '—'}</td></tr>))}
      </Table>
      {list.data && list.data.items.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing matches yet.</p>}
    </div>
  );
}

function FeeWallet() {
  const q = useQuery({ queryKey: ['admin', 'fee-wallet'], queryFn: () => api<any>('/admin/fee-wallet'), refetchInterval: 30_000 });
  const d = q.data;
  if (!d) return null;
  if (!d.configured) return <p className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-300">The fee wallet is not set (ZYVA_FEE_ACCOUNT). Trading fees have nowhere to go until it is.</p>;
  return (
    <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
      <div><p className="text-xs text-muted">Platform fee wallet</p><p className="num text-xs">{d.address}</p></div>
      {d.error ? <p className="text-sm text-down">{d.error}</p> : <><div><p className="text-xs text-muted">SOL</p><p className="num font-bold">{Number(d.sol).toFixed(4)}</p></div><div><p className="text-xs text-muted">USDC</p><p className="num font-bold">{Number(d.usdc).toFixed(2)}</p></div></>}
      <p className="basis-full text-[11px] text-muted">Every trade's Zyva fee is sent here inside the same transaction as the swap.</p>
    </div>
  );
}

function Withdrawals({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const list = useQuery({ queryKey: ['admin', 'wd', status], queryFn: () => api<any>(`/admin/withdrawals${status ? `?status=${status}` : ''}`), refetchInterval: 10_000 });
  const cancel = useMutation({ mutationFn: (v: { id: string; reason: string }) => api(`/admin/withdrawals/${v.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'cancel', reason: v.reason }) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  return (
    <div className="space-y-3">
      <select className="input max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['held', 'pending', 'submitted', 'confirmed', 'failed', 'cancelled'].map((s) => <option key={s}>{s}</option>)}</select>
      <ErrorNote error={cancel.error} />
      <Table head={['User', 'Asset', 'USD', 'To', 'Status', 'Age', '']}>
        {list.data?.items.map((w: any) => (
          <tr key={w.id}><td className="px-3 py-2"><UserLink handle={w.handle} /></td><td className="px-3 py-2">{w.asset}<span className="ml-1 text-xs capitalize text-muted">{w.chain_id ?? 'solana'}</span></td><td className="px-3 py-2 num">{fmtUsd(w.usd_value)}</td>
            <td className="px-3 py-2 num">{short(w.to_address)}</td><td className="px-3 py-2">{w.status}{w.status === 'held' && w.release_at ? ` until ${new Date(w.release_at).toLocaleString()}` : ''}</td>
            <td className="px-3 py-2 text-muted">{timeAgo(w.created_at)}</td>
            <td className="px-3 py-2">{isAdmin && ['held', 'pending'].includes(w.status) && <button className="text-xs text-down underline" onClick={() => { const r = reasonPrompt('cancel withdrawal'); if (r) cancel.mutate({ id: w.id, reason: r }); }}>Cancel</button>}</td></tr>))}
      </Table>
    </div>
  );
}

function KillSwitches({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'ks'], queryFn: () => api<any>('/admin/kill-switches') });
  const [mint, setMint] = useState('');
  const set = useMutation({ mutationFn: (b: any) => api('/admin/kill-switches', { method: 'PUT', body: JSON.stringify(b) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'ks'] }) });
  const toggle = (key: string, enabled: boolean) => { const reason = reasonPrompt(`${enabled ? 'DISABLE' : 're-enable'} ${key}`); if (reason) set.mutate({ key, enabled, reason }); };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">A switch that is ON disables that feature for everyone immediately. Token switches block trading of one mint.</p>
      <ErrorNote error={set.error} />
      <div className="card divide-y divide-line">
        {list.data?.items.map((s: any) => (
          <div key={s.key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <div className="min-w-0"><p className="truncate font-medium">{s.key}</p>{s.reason && <p className="truncate text-xs text-muted">{s.reason}</p>}</div>
            <div className="flex items-center gap-3"><span className={`rounded-full px-2 py-0.5 text-xs ${s.enabled ? 'bg-down/15 text-down' : 'bg-up/15 text-up'}`}>{s.enabled ? 'OFF (blocked)' : 'on'}</span>
              {isAdmin && <button className={s.enabled ? 'btn-up !py-1.5' : 'btn-down !py-1.5'} onClick={() => toggle(s.key, !s.enabled)}>{s.enabled ? 'Re-enable' : 'Disable'}</button>}</div>
          </div>))}
      </div>
      <ChainTrading isAdmin={isAdmin} />
      {isAdmin && (
        <form className="card flex gap-2 p-4" onSubmit={(e) => { e.preventDefault(); if (mint.trim()) { toggle(`token:${mint.trim()}`, true); setMint(''); } }}>
          <input className="input" placeholder="Token mint address to block" value={mint} onChange={(e) => setMint(e.target.value)} /><button className="btn-down">Block token</button>
        </form>)}
    </div>
  );
}

/** Buying and selling coins on other networks. Starts OFF; turn a network on when you are ready for users to trade there. */
function ChainTrading({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'chains'], queryFn: () => api<any>('/admin/chains') });
  const set = useMutation({ mutationFn: (b: { id: string; enabled: boolean }) => api('/admin/chains', { method: 'PUT', body: JSON.stringify(b) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'chains'] }) });
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Other networks: when ON, users can search, buy and sell coins on that network. Turn on only when you are ready.</p>
      <ErrorNote error={set.error} />
      <div className="card divide-y divide-line">
        {list.data?.items.map((c: any) => (
          <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <p className="font-medium">{c.name}</p>
            <div className="flex items-center gap-3"><span className={`rounded-full px-2 py-0.5 text-xs ${c.enabled ? 'bg-up/15 text-up' : 'bg-white/10 text-muted'}`}>{c.enabled ? 'Trading ON' : 'Trading off'}</span>
              {isAdmin && <button className={c.enabled ? 'btn-down !py-1.5' : 'btn-up !py-1.5'} disabled={set.isPending} onClick={() => set.mutate({ id: c.id, enabled: !c.enabled })}>{c.enabled ? 'Turn off' : 'Turn on'}</button>}</div>
          </div>))}
      </div>
    </div>
  );
}

function Fees({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'fees'], queryFn: () => api<any>('/admin/fee-schedules') });
  const [rows, setRows] = useState([{ tier: 'T1', minUsd: '5', maxUsd: '50', rateBps: 50 }, { tier: 'T2', minUsd: '50', maxUsd: '250', rateBps: 40 }, { tier: 'T3', minUsd: '250', maxUsd: '1000', rateBps: 30 }, { tier: 'T4', minUsd: '1000', maxUsd: '5000', rateBps: 25 }, { tier: 'T5', minUsd: '5000', maxUsd: '', rateBps: 20 }]);
  const [when, setWhen] = useState('');
  const publish = useMutation({
    mutationFn: () => api('/admin/fee-schedules', { method: 'POST', body: JSON.stringify({ effectiveFrom: new Date(when).toISOString(), tiers: rows.map((r) => ({ ...r, maxUsd: r.maxUsd === '' ? null : r.maxUsd })) }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'fees'] }),
  });
  const upd = (i: number, k: string, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: k === 'rateBps' ? Number(v) : v } : r)));
  return (
    <div className="space-y-4">
      <Table head={['Version', 'Effective from', 'Tiers']}>
        {list.data?.items.map((s: any) => <tr key={s.version}><td className="px-3 py-2">v{s.version}</td><td className="px-3 py-2">{new Date(s.effective_from).toLocaleString()}</td>
          <td className="px-3 py-2 text-xs">{s.tiers.map((t: any) => `${t.tier}: $${t.minUsd}${t.maxUsd ? '–$' + t.maxUsd : '+'} @ ${t.rateBps / 100}%`).join(' · ')}</td></tr>)}
      </Table>
      {isAdmin && (
        <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (window.confirm('Publish this fee schedule? It cannot be edited afterwards.')) publish.mutate(); }}>
          <h3 className="font-semibold">Publish new schedule</h3>
          <p className="text-xs text-muted">Tiers must be contiguous, start at $5, and the last tier must be unbounded (leave max empty). Existing quotes are never re-priced.</p>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-4 gap-2">
              <input className="input" value={r.tier} onChange={(e) => upd(i, 'tier', e.target.value)} aria-label="Tier" />
              <input className="input" value={r.minUsd} onChange={(e) => upd(i, 'minUsd', e.target.value)} aria-label="Min USD" />
              <input className="input" value={r.maxUsd} placeholder="∞" onChange={(e) => upd(i, 'maxUsd', e.target.value)} aria-label="Max USD" />
              <input className="input" type="number" value={r.rateBps} onChange={(e) => upd(i, 'rateBps', e.target.value)} aria-label="Rate bps" />
            </div>))}
          <div><label className="label" htmlFor="when">Effective from</label><input id="when" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} required /></div>
          <ErrorNote error={publish.error} />
          <button className="btn-primary" disabled={publish.isPending}>{publish.isPending ? <Spinner /> : publish.isSuccess ? 'Published ✓' : 'Publish'}</button>
        </form>)}
    </div>
  );
}

function Announcements({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'ann'], queryFn: () => api<any>('/admin/announcements') });
  const [f, setF] = useState({ message: '', level: 'info' });
  const done = () => { qc.invalidateQueries({ queryKey: ['admin', 'ann'] }); qc.invalidateQueries({ queryKey: ['announcements'] }); };
  const create = useMutation({ mutationFn: () => api('/admin/announcements', { method: 'POST', body: JSON.stringify(f) }), onSuccess: () => { setF({ message: '', level: 'info' }); done(); } });
  const toggle = useMutation({ mutationFn: (v: { id: number; active: boolean }) => api('/admin/announcements', { method: 'PATCH', body: JSON.stringify(v) }), onSuccess: done });
  return (
    <div className="space-y-3">
      {isAdmin && (
        <form className="card flex flex-wrap gap-2 p-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <input className="input flex-1" placeholder="Banner message shown to all users" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required minLength={3} maxLength={240} />
          <select className="input w-auto" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option>info</option><option>warning</option><option>critical</option></select>
          <button className="btn-primary" disabled={create.isPending}>Post</button>
        </form>)}
      <ErrorNote error={create.error ?? toggle.error} />
      <div className="card divide-y divide-line text-sm">
        {list.data?.items.map((a: any) => (
          <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3"><span className={a.active ? '' : 'text-muted line-through'}>[{a.level}] {a.message}</span>
            {isAdmin && <button className="text-xs underline" onClick={() => toggle.mutate({ id: a.id, active: !a.active })}>{a.active ? 'Hide' : 'Show'}</button>}</div>))}
        {!list.data?.items.length && <p className="p-4 text-muted">No announcements.</p>}
      </div>
    </div>
  );
}

function Audit() {
  const list = useQuery({ queryKey: ['admin', 'audit'], queryFn: () => api<any>('/admin/audit') });
  return (
    <Table head={['When', 'Who', 'Action', 'Target', 'Detail']}>
      {list.data?.items.map((a: any) => <tr key={a.id}><td className="px-3 py-2 text-muted">{new Date(a.created_at).toLocaleString()}</td><td className="px-3 py-2">@{a.actor ?? 'system'}</td><td className="px-3 py-2">{a.action}</td>
        <td className="px-3 py-2 text-xs">{a.target_type}:{String(a.target_id).slice(0, 12)}</td><td className="px-3 py-2 text-xs text-muted">{a.detail?.reason ?? ''}</td></tr>)}
    </Table>
  );
}

const RANGES = [[1, '24h'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']] as const;

/** How Zyva earns: the fee on every filled trade, straight from recorded fills. Plus the quoted-vs-charged reconciliation check. */
function Earnings() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['admin', 'earnings', days], queryFn: () => api<any>(`/admin/earnings?days=${days}`), refetchInterval: 30_000 });
  const rec = useQuery({ queryKey: ['admin', 'reconcile', days], queryFn: () => api<any>(`/admin/reconcile?days=${Math.min(days, 90)}`) });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data; const t = d.totals; const p = d.periods;
  const avg = Number(t.volume) > 0 ? (Number(t.fees) / Number(t.volume)) * 100 : 0;
  return (
    <div className="space-y-4">
      <FeeWallet />
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map(([n, label]) => <button key={n} onClick={() => setDays(n)} className={`rounded-xl px-3 py-1.5 text-sm ${days === n ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted hover:text-white'}`}>{label}</button>)}
        <a className="btn-ghost ml-auto !px-3 !py-1.5 text-xs" href={`/api/v1/admin/earnings?days=${days}&format=csv`}>Download CSV</a>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat k={`Fees earned (${days === 1 ? '24h' : days + 'd'})`} v={fmtUsd(t.fees)} /><Stat k="Trading volume" v={fmtUsd(t.volume)} />
        <Stat k="Trades" v={t.trades} /><Stat k="Active traders" v={t.traders} />
        <Stat k="Average fee rate" v={`${avg.toFixed(3)}%`} /><Stat k="Last 24h" v={fmtUsd(p.d1)} />
        <Stat k="Last 7 days" v={fmtUsd(p.d7)} /><Stat k="All time" v={fmtUsd(p.all_time)} />
      </div>
      <p className="text-xs text-muted">Zyva earns one tiered fee on each filled trade (0.50% down to 0.20% by trade size). It is taken inside the swap, in SOL or USDC, and shown to the user before they confirm. Network fees go to Solana, not to Zyva.</p>

      <div className="card space-y-2 p-4">
        <div className="flex items-center justify-between"><h3 className="font-semibold">Fee check (quoted vs charged)</h3>
          {rec.data && <span className={`chip ${rec.data.mismatches.length ? 'text-down' : 'text-up'}`}>{rec.data.mismatches.length ? `${rec.data.mismatches.length} mismatch${rec.data.mismatches.length > 1 ? 'es' : ''}` : 'All match'}</span>}</div>
        {rec.isLoading ? <Skeleton className="h-10" /> : rec.error ? <ErrorNote error={rec.error} /> : (
          <>
            <p className="text-xs text-muted">Checked {rec.data.checked} fills from the last {rec.data.days} days. Every fee charged must equal the fee quoted and equal rate x trade size.</p>
            {rec.data.mismatches.length > 0 && (
              <Table head={['User', 'Problem', 'Quoted', 'Charged']}>
                {rec.data.mismatches.map((m: any) => <tr key={m.fillId}><td className="px-3 py-2"><UserLink handle={m.handle} /></td><td className="px-3 py-2">{m.problem}</td><td className="px-3 py-2 num">{m.quoted}</td><td className="px-3 py-2 num text-down">{m.charged}</td></tr>)}
              </Table>)}
            <p className="text-[11px] text-muted">The check that the fee wallet really received these amounts on-chain needs your Solana RPC connected, so it is not included here yet.</p>
          </>)}
      </div>

      {d.swaps?.length > 0 && (
        <div><h3 className="mb-2 text-sm font-semibold">Cross-chain swaps (fee as quoted)</h3>
          <Table head={['Route', 'Swaps', 'Volume', 'Fees']}>
            {d.swaps.map((r: any) => <tr key={r.engine}><td className="px-3 py-2">{r.engine === 'thorchain' ? 'THORChain (Bitcoin, XRP, Tron…)' : 'LI.FI (Ethereum networks)'}</td><td className="px-3 py-2 num">{r.swaps}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
          </Table>
          <p className="mt-1 text-xs text-muted">Swap fees are paid out by LI.FI or THORChain to your fee wallet or THORName, not by Zyva's own trades, so they are not in the totals above and are not checked on chain here.</p>
        </div>)}
      <div className="grid gap-4 md:grid-cols-2">
        <div><h3 className="mb-2 text-sm font-semibold">By fee tier</h3>
          <Table head={['Tier', 'Rate', 'Trades', 'Volume', 'Fees']}>
            {d.byTier.map((r: any) => <tr key={r.tier}><td className="px-3 py-2">{r.tier}</td><td className="px-3 py-2 num">{(r.rate_bps / 100).toFixed(2)}%</td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
          </Table></div>
        <div><h3 className="mb-2 text-sm font-semibold">Collected in</h3>
          <Table head={['Asset', 'Trades', 'Fees']}>
            {d.byAsset.map((r: any) => <tr key={r.asset}><td className="px-3 py-2">{r.asset}</td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
          </Table></div>
        <div><h3 className="mb-2 text-sm font-semibold">Top tokens by fees</h3>
          <Table head={['Token', 'Trades', 'Volume', 'Fees']}>
            {d.byToken.map((r: any) => <tr key={r.address}><td className="px-3 py-2">{r.symbol}</td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
          </Table></div>
        <div><h3 className="mb-2 text-sm font-semibold">Top traders by fees paid</h3>
          <Table head={['Trader', 'Trades', 'Volume', 'Fees']}>
            {d.topPayers.map((r: any) => <tr key={r.handle}><td className="px-3 py-2"><UserLink handle={r.handle} /></td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
          </Table></div>
      </div>
      <div><h3 className="mb-2 text-sm font-semibold">Day by day</h3>
        <Table head={['Day', 'Trades', 'Volume', 'Fees']}>
          {d.daily.map((r: any) => <tr key={r.day}><td className="px-3 py-2">{String(r.day).slice(0, 10)}</td><td className="px-3 py-2 num">{r.trades}</td><td className="px-3 py-2 num">{fmtUsd(r.volume)}</td><td className="px-3 py-2 num">{fmtUsd(r.fees)}</td></tr>)}
        </Table></div>
    </div>
  );
}

function SmartWallets({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [address, setAddress] = useState(''), [label, setLabel] = useState('');
  const list = useQuery({ queryKey: ['admin', 'smart-wallets'], queryFn: () => api<any>('/admin/smart-wallets') });
  const add = useMutation({ mutationFn: () => api('/admin/smart-wallets', { method: 'POST', body: JSON.stringify({ address: address.trim(), label: label.trim() }) }), onSuccess: () => { setAddress(''); setLabel(''); qc.invalidateQueries({ queryKey: ['admin', 'smart-wallets'] }); } });
  const del = useMutation({ mutationFn: (a: string) => api(`/admin/smart-wallets?address=${a}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'smart-wallets'] }) });
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">Wallets whose buys you trust. When 2 or more of them (plus Zyva's own proven traders) buy the same token within 30 minutes, it shows under "Smart money" on Trending and users get a notification. After changing this list, run <code>npm run sync-smart</code> so Helius watches the new addresses.</p>
      {isAdmin && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <input className="input min-w-[16rem] flex-1" placeholder="Solana wallet address" value={address} onChange={(e) => setAddress(e.target.value)} required />
          <input className="input w-40" placeholder="Label (optional)" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn-primary !py-2" disabled={add.isPending}>Add</button>
        </form>)}
      <ErrorNote error={add.error ?? del.error} />
      <Table head={['Label', 'Address', 'Status', '']}>
        {list.data?.items.map((w: any) => (
          <tr key={w.address}><td className="px-3 py-2">{w.label || '—'}</td><td className="px-3 py-2 num">{short(w.address)}</td><td className="px-3 py-2">{w.active ? 'Watching' : 'Removed'}</td>
            <td className="px-3 py-2">{isAdmin && w.active && <button className="text-xs text-down underline" onClick={() => del.mutate(w.address)}>Remove</button>}</td></tr>))}
      </Table>
    </div>
  );
}


const W = ['d1', 'd7', 'd30', 'total'] as const;
const WL = ['24 hours', '7 days', '30 days', 'All time'];
/** Volume, fees, signups and money in/out for 24 hours, 7 days, 30 days and all time. */
function Analytics() {
  const q = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => api<any>('/admin/analytics'), refetchInterval: 30_000 });
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data;
  const rows: [string, any, boolean][] = [
    ['Spot trading volume', d.spotVol, true], ['Fees earned (spot)', d.spotFees, true], ['Spot trades', d.spotTrades, false],
    ['Swap volume', d.swaps, true], ['Perps volume', d.perps, true], ['New users', d.signups, false],
    ['Deposits (count)', d.deposits, false], ['Withdrawals (USD)', d.withdrawals, true],
  ];
  return (
    <div className="space-y-4">
      <Table head={['', ...WL]}>
        {rows.map(([label, v, usd]) => <tr key={label}><td className="px-3 py-2 text-muted">{label}</td>{W.map((k) => <td key={k} className="px-3 py-2 num">{v ? (usd ? fmtUsd(v[k]) : Number(v[k]).toLocaleString()) : '—'}</td>)}</tr>)}
        <tr><td className="px-3 py-2 text-muted">Active traders</td>{W.map((k) => <td key={k} className="px-3 py-2 num">{k === 'total' ? '—' : d.active?.[k] ?? 0}</td>)}</tr>
      </Table>
      <div className="grid gap-4 lg:grid-cols-2">
        <div><p className="mb-1 text-xs font-medium text-muted">Top tokens this week</p>
          <Table head={['Token', 'Volume', 'Trades']}>{d.topTokens.map((t: any) => <tr key={t.address}><td className="px-3 py-2">{t.symbol}</td><td className="px-3 py-2 num">{fmtUsd(t.volume)}</td><td className="px-3 py-2 num">{t.trades}</td></tr>)}</Table></div>
        <div><p className="mb-1 text-xs font-medium text-muted">Top traders this week</p>
          <Table head={['Trader', 'Volume', 'Fees', 'Trades']}>{d.topTraders.map((t: any) => <tr key={t.id}><td className="px-3 py-2"><UserLink handle={t.handle} /></td><td className="px-3 py-2 num">{fmtUsd(t.volume)}</td><td className="px-3 py-2 num">{fmtUsd(t.fees)}</td><td className="px-3 py-2 num">{t.trades}</td></tr>)}</Table></div>
      </div>
      <p className="text-xs text-muted">Referral earnings owed right now: <b className="num text-white">{fmtUsd(d.referralOwed)}</b></p>
    </div>
  );
}

const TYPES = [['', 'Everything'], ['trade', 'Trades'], ['swap', 'Swaps'], ['perp', 'Perps'], ['deposit', 'Deposits'], ['withdrawal', 'Withdrawals'], ['signup', 'Sign-ups']] as const;
/** Every event on the platform in one live list, filterable by type. */
function Activity() {
  const [type, setType] = useState('');
  const q = useQuery({ queryKey: ['admin', 'activity', type], queryFn: () => api<any>(`/admin/activity?limit=100${type ? `&type=${type}` : ''}`), refetchInterval: 10_000 });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{TYPES.map(([k, l]) => <button key={k} onClick={() => setType(k)} className={`rounded-xl px-3 py-1.5 text-sm ${type === k ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted hover:text-white'}`}>{l}</button>)}</div>
      {q.isLoading ? <Skeleton className="h-48" /> : q.error ? <ErrorNote error={q.error} /> : (
        <Table head={['When', 'User', 'Type', 'What', 'Asset', 'USD', 'Fee', 'Status']}>
          {q.data.items.map((r: any, i: number) => (
            <tr key={i}><td className="px-3 py-2 text-muted">{timeAgo(r.at)}</td><td className="px-3 py-2"><UserLink handle={r.handle} /></td><td className="px-3 py-2">{r.type}</td><td className="px-3 py-2">{r.label}</td>
              <td className="px-3 py-2">{r.asset ? short(String(r.asset)) : ''}</td><td className="px-3 py-2 num">{r.usd != null ? fmtUsd(r.usd) : ''}</td><td className="px-3 py-2 num">{r.fee != null ? fmtUsd(r.fee) : ''}</td>
              <td className={`px-3 py-2 ${/fail|reject/.test(String(r.status)) ? 'text-down' : ''}`}>{r.status}</td></tr>))}
        </Table>)}
    </div>
  );
}

/** Who has invited people, what they have earned, and the button that pays them. */
function Referrals({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin', 'referrals', search], queryFn: () => api<any>(`/admin/referrals?q=${encodeURIComponent(search)}`), refetchInterval: 20_000 });
  const detail = useQuery({ queryKey: ['admin', 'referrer', sel], queryFn: () => api<any>(`/admin/referrals?referrer=${sel}`), enabled: !!sel });
  const mk = useMutation({ mutationFn: () => api('/admin/referrals/wallet', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  const pay = useMutation({
    mutationFn: (id: string) => api<any>('/admin/referrals/release', { method: 'POST', body: JSON.stringify({ referrerId: id }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data;
  const w = d.wallet;
  const release = (r: any) => {
    if (!window.confirm(`Send $${Number(r.owed).toFixed(2)} USDC to @${r.handle}? This moves real money and cannot be undone.`)) return;
    pay.mutate(r.id);
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Inviters earn <b className="text-white">{d.settings.ratePct}%</b> of the fee Zyva earns on each trade by someone they invited, for <b className="text-white">{d.settings.months} months</b> after that person joined. Minimum payout ${d.settings.minPayoutUsd}.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat k="Owed now" v={fmtUsd(d.totals.owed)} /><Stat k="Paid out" v={fmtUsd(d.totals.paid)} />
        <Stat k="Fees from invited users" v={fmtUsd(d.totals.fees_generated)} /><Stat k="Invited users" v={d.totals.invited_users} />
      </div>
      <div className="card space-y-2 p-4 text-sm">
        <p className="font-medium">Payout wallet</p>
        {!w.created ? (
          <div className="space-y-2"><p className="text-muted">Payouts are sent from a wallet Zyva creates for this. Its keys are held by Privy. Create it once, then send it some USDC and a little SOL for network fees.</p>
            {isAdmin && <button className="btn-primary" disabled={mk.isPending} onClick={() => mk.mutate()}>{mk.isPending ? <Spinner /> : 'Create payout wallet'}</button>}<ErrorNote error={mk.error} /></div>
        ) : (
          <div className="space-y-1"><p className="num break-all text-xs">{w.address}</p>
            {w.error ? <p className="text-down">{w.error}</p> : <p className="text-muted">Holds <b className="num text-white">{Number(w.usdc).toFixed(2)} USDC</b> and <b className="num text-white">{Number(w.sol).toFixed(4)} SOL</b>. {Number(w.usdc) < Number(d.totals.owed) && <span className="text-down">Not enough USDC to pay everything owed.</span>}</p>}</div>
        )}
      </div>
      <input className="input" placeholder="Search inviter handle or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ErrorNote error={pay.error} />
      {pay.data && <p className="text-sm text-up">Sent ${Number(pay.data.amountUsd).toFixed(2)} USDC. Transaction {short(pay.data.tx)}.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Table head={['Inviter', 'Invited', 'Owed', 'Paid', '']}>
          {d.referrers.map((r: any) => (
            <tr key={r.id} onClick={() => setSel(r.id)} className={`cursor-pointer hover:bg-panel2 ${sel === r.id ? 'bg-panel2' : ''}`}>
              <td className="px-3 py-2"><UserLink handle={r.handle} /></td><td className="px-3 py-2 num">{r.invited} ({r.traders} traded)</td>
              <td className="px-3 py-2 num">{fmtUsd(r.owed)}{Number(r.processing) > 0 ? ` (+${fmtUsd(r.processing)} sending)` : ''}</td><td className="px-3 py-2 num">{fmtUsd(r.paid)}</td>
              <td className="px-3 py-2 text-right">{isAdmin && w.created && Number(r.owed) >= d.settings.minPayoutUsd && <button className="btn-up" disabled={pay.isPending} onClick={(e) => { e.stopPropagation(); release(r); }}>{pay.isPending ? <Spinner /> : 'Release'}</button>}</td>
            </tr>))}
          {d.referrers.length === 0 && <tr><td className="px-3 py-4 text-muted" colSpan={5}>No one has invited anyone yet.</td></tr>}
        </Table>
        <div>
          {!sel ? <Empty title="Select an inviter" hint="See who they invited, what each person generated and their payout history." /> : detail.isLoading ? <Skeleton className="h-48" /> : detail.data && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted">Invited users</p>
              <Table head={['User', 'Volume', 'Fees', 'Earned']}>
                {detail.data.invited.map((u: any) => <tr key={u.id}><td className="px-3 py-2"><UserLink handle={u.handle} /></td><td className="px-3 py-2 num">{fmtUsd(u.volume)}</td><td className="px-3 py-2 num">{fmtUsd(u.fees)}</td><td className="px-3 py-2 num">{fmtUsd(u.earned)}</td></tr>)}
              </Table>
              <p className="text-xs font-medium text-muted">Payouts</p>
              <Table head={['When', 'Amount', 'Status', 'Transaction']}>
                {detail.data.payouts.map((p: any) => <tr key={p.id}><td className="px-3 py-2 text-muted">{timeAgo(p.created_at)}</td><td className="px-3 py-2 num">{fmtUsd(p.amount_usd)}</td>
                  <td className={`px-3 py-2 ${p.status === 'failed' ? 'text-down' : ''}`} title={p.error ?? ''}>{p.status}</td><td className="px-3 py-2 num">{p.tx_hash ? short(p.tx_hash) : ''}</td></tr>)}
                {detail.data.payouts.length === 0 && <tr><td className="px-3 py-3 text-muted" colSpan={4}>None yet.</td></tr>}
              </Table>
            </div>)}
        </div>
      </div>
    </div>
  );
}
