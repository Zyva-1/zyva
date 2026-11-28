'use client';
import { PrivyProvider } from '@privy-io/react-auth';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { persistCache, restoreCache } from '@/lib/client/persist';
import { AuthProvider, DemoAuthProvider } from '@/lib/client/auth';
import { DEMO } from '@/lib/client/demo';

// Privy needs to know which Solana network its wallet signs for. It reads through Zyva's own /api/v1/rpc (keeps the private RPC key on the server),
// unless NEXT_PUBLIC_SOLANA_RPC_URL is set. The browser only signs; Zyva's server sends.
const solanaFor = (origin: string) => {
  const http = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || `${origin}/api/v1/rpc`;
  return { rpcs: { 'solana:mainnet': { rpc: createSolanaRpc(http), rpcSubscriptions: createSolanaRpcSubscriptions(http.replace(/^http/, 'ws')) } } };
};

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false } } }));
  useEffect(() => { restoreCache(qc); return persistCache(qc); }, [qc]);   // show last-seen data instantly, refresh behind it
  const solana = useMemo(() => solanaFor(typeof window === 'undefined' ? 'http://localhost:3000' : window.location.origin), []);
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? '';
  if (DEMO) return <QueryClientProvider client={qc}><DemoAuthProvider>{children}</DemoAuthProvider></QueryClientProvider>;
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ['email', 'google'],
        solana,
        appearance: { theme: 'dark', accentColor: '#a3b5ff', logo: '/logo.png' },
        // Non-custodial embedded wallets, created at signup. Zyva never sees the keys.
        // Solana = trading wallet. Ethereum = one address that receives on every EVM network (Ethereum, Base, BNB Chain, ...).
        // 'all-users' also gives existing accounts an Ethereum wallet the next time they sign in.
        embeddedWallets: { solana: { createOnLogin: 'users-without-wallets' }, ethereum: { createOnLogin: 'all-users' } } as any,
      }}
    >
      <QueryClientProvider client={qc}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
