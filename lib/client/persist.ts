import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query';

/**
 * Remember the last data the user saw, so a page opens instantly with it and then refreshes in the background
 * (instead of a blank skeleton while slow servers answer). Only a short allowlist of queries is kept, for up to 24 hours,
 * and everything is wiped on sign-out. Wrapped in try/catch: storage can be unavailable (private windows) and the app works without it.
 */
const STORE = 'zyva_qc_v1';
const KEEP = new Set(['majors', 'trending', 'portfolio', 'multichain', 'watchlist-home', 'leaderboard-home', 'feed-mini', 'notifications', 'tx-history']);
const MAX_AGE_MS = 24 * 3600_000;

export function restoreCache(qc: QueryClient) {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return;
    const { t, state } = JSON.parse(raw);
    if (Date.now() - t > MAX_AGE_MS) { localStorage.removeItem(STORE); return; }
    hydrate(qc, state);
  } catch { /* ignore */ }
}

export function persistCache(qc: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    try {
      const state = dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.status === 'success' && KEEP.has(String(q.queryKey[0])) });
      localStorage.setItem(STORE, JSON.stringify({ t: Date.now(), state }));
    } catch { /* quota or unavailable */ }
  };
  const off = qc.getQueryCache().subscribe(() => { if (!timer) timer = setTimeout(save, 2000); });
  return () => { off(); if (timer) clearTimeout(timer); };
}

export function clearPersistedCache() { try { localStorage.removeItem(STORE); } catch { /* ignore */ } }
