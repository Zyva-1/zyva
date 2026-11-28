'use client';
import { clearPersistedCache } from '@/lib/client/persist';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { api } from '@/lib/client/api';

export interface Me {
  id: string; handle: string; email: string | null; bio: string | null;
  privacy_mode: 'public' | 'followers' | 'private'; privacy_set: boolean; pin_set: boolean; trade_delay_s: number; wallet_address: string | null; role: 'user' | 'support' | 'admin'; referral_code: string | null;
}
interface Ctx { me: Me | null; loading: boolean; error: string | null; refreshMe: () => Promise<void>; signOut: () => Promise<void> }
const AuthCtx = createContext<Ctx>({ me: null, loading: true, error: null, refreshMe: async () => {}, signOut: async () => {} });
export const useAuth = () => useContext(AuthCtx);

/** Bridges Privy login -> Zyva session (JWT + refresh cookie). One user = one Solana wallet. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, getAccessToken, logout } = usePrivy();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const exchanging = useRef(false);
  const haveMe = useRef(false);

  // Fast path: if the Zyva session cookie is still good, show the app right away. Waiting for Privy to start up and re-confirm
  // the login (several network trips) on every page load is what made each hard load sit on a spinner.
  useEffect(() => {
    let live = true;
    api<{ user: Me }>('/me').then((r) => { if (live && r?.user) { haveMe.current = true; setMe(r.user); setLoading(false); } }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  const refreshMe = useCallback(async () => {
    try { setMe((await api<{ user: Me }>('/me')).user); } catch { setMe(null); }
  }, []);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      if (authenticated && !exchanging.current && !haveMe.current) {
        exchanging.current = true; setError(null);
        try {
          const token = await getAccessToken();
          if (token) {
            // the embedded wallet can take a moment to appear right after first login
            for (let i = 0; i < 6; i++) {
              try { await api('/auth/session', { method: 'POST', body: JSON.stringify({ privyToken: token, ref: (() => { try { return sessionStorage.getItem('zyva_ref') ?? undefined; } catch { return undefined; } })() }) }); break; }
              catch (e: any) { if (e.code !== 'WALLET_PENDING' || i === 5) throw e; await new Promise((r) => setTimeout(r, 1500)); }
            }
          }
          await refreshMe();
        } catch (e: any) { setMe(null); setError(`${e?.code ?? 'ERROR'}: ${e?.message ?? 'Could not finish signing you in'}`); } finally { exchanging.current = false; }
      } else if (!authenticated) {
        // Privy says signed out. If the fast path already restored a Zyva session, trust it only until Privy is sure (it is: ready is true here).
        haveMe.current = false; setMe(null);
      }
      setLoading(false);
    })();
  }, [ready, authenticated, getAccessToken, refreshMe]);

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    await logout();
    clearPersistedCache();
    setMe(null);
    window.location.href = '/login';
  }, [logout]);

  return <AuthCtx.Provider value={{ me, loading, error, refreshMe, signOut }}>{children}</AuthCtx.Provider>;
}

/** Demo mode: signed in as a sample admin account, no Privy. */
export function DemoAuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const refreshMe = useCallback(async () => { setMe((await api<{ user: Me }>('/me')).user); }, []);
  useEffect(() => { refreshMe(); }, [refreshMe]);
  const signOut = useCallback(async () => { window.location.href = '/home'; }, []);
  return <AuthCtx.Provider value={{ me, loading: !me, error: null, refreshMe, signOut }}>{children}</AuthCtx.Provider>;
}
