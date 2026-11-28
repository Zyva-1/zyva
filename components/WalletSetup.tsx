'use client';
import { useEffect, useRef } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { useCreateWallet } from '@privy-io/react-auth/extended-chains';
import { DEMO } from '@/lib/client/demo';
import { useAuth } from '@/lib/client/auth';
import { api } from '@/lib/client/api';
import { PRIVY_EXTENDED } from '@/lib/wallet/assets';

/**
 * Gives the signed-in user a wallet on every extra chain Privy supports (Bitcoin, Tron, TON, Sui, Aptos, XRP),
 * then tells the server so the addresses show up in Deposit. Runs once per sign-in. A chain that is switched off
 * in the Privy dashboard is skipped quietly and retried at the next sign-in. No UI.
 */
export function WalletSetup() { return DEMO ? null : <Real />; }
function Real() {
  const { me } = useAuth();
  const { ready, user } = usePrivy();
  const { createWallet } = useCreateWallet();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || !user || !me || started.current) return;
    started.current = true;
    const have = new Set((user.linkedAccounts as any[]).filter((a) => a.type === 'wallet' && (a.walletClientType === 'privy' || a.connectorType === 'embedded')).map((a) => a.chainType));
    (async () => {
      let made = 0;
      for (const chainType of Object.keys(PRIVY_EXTENDED)) {
        if (have.has(chainType)) continue;
        try { await createWallet({ chainType: chainType as any }); made++; }
        catch (e) { console.warn(`[wallets] could not create a ${chainType} wallet`, e); }
      }
      if (made > 0) await api('/wallet/sync', { method: 'POST' }).catch(() => {});
    })();
  }, [ready, user, me, createWallet]);

  return null;
}
