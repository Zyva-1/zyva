'use client';
import { useState } from 'react';
import { usePrivy, useSigners } from '@privy-io/react-auth';
import { DEMO } from '@/lib/client/demo';
import { useAuth } from '@/lib/client/auth';
import { ErrorNote, Spinner } from '@/components/ui/bits';

/**
 * One-tap trading needs the user to approve a Privy SESSION SIGNER on their wallet.
 * The session policy (configured in the Privy dashboard) limits server-initiated signing to Jupiter + the Zyva fee
 * account and a max size. Withdrawals and anything outside the policy always need fresh user confirmation.
 */
export function TradingSetup(props: { compact?: boolean }) { return DEMO ? null : <TradingSetupReal {...props} />; }
function TradingSetupReal({ compact }: { compact?: boolean }) {
  const { me } = useAuth();
  const { user, ready } = usePrivy();
  const { addSigners } = useSigners();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const wallet: any = (user?.linkedAccounts as any[] | undefined)?.find((a) => a.type === 'wallet' && a.chainType === 'solana' && a.walletClientType === 'privy');
  const enabled = done || Boolean(wallet?.delegated);
  const signerId = process.env.NEXT_PUBLIC_PRIVY_SIGNER_ID;
  if (!ready || !me || enabled || !signerId) return null; // not configured yet: nothing for the user to do, so no banner

  const enable = async () => {
    setBusy(true); setErr(null);
    try {
      if (!signerId) throw new Error('One-tap trading is not configured yet (missing signer id).');
      const policy = process.env.NEXT_PUBLIC_PRIVY_POLICY_ID;
      await addSigners({ address: wallet.address, signers: [{ signerId, ...(policy ? { policyIds: [policy] } : {}) }] });
      setDone(true);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  return (
    <div className={`card border-brand/40 ${compact ? 'p-4' : 'p-5'}`}>
      <p className="font-semibold">Turn on one-tap trading</p>
      <p className="mt-1 text-sm text-muted">Approve a limited session so trades inside your rules sign instantly. It can only touch the swap router and Zyva’s fee account, up to a size cap. Your keys stay yours and withdrawals always ask you first.</p>
      <ErrorNote error={err} />
      <button className="btn-primary mt-3" onClick={enable} disabled={busy}>{busy ? <Spinner /> : 'Enable one-tap trading'}</button>
    </div>
  );
}
