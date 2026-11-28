'use client';
import { useCallback } from 'react';
import { useSignMessage, useWallets } from '@privy-io/react-auth/solana';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { requestPin } from '@/components/wallet/PinPrompt';

/** Step-up before money moves: the transaction PIN, then a wallet signature (see /api/v1/auth/step-up). Privy shows its own confirmation / MFA prompt when signing. */
export function useStepUp() {
  const { me } = useAuth();
  const { wallets } = useWallets();
  const { signMessage } = useSignMessage();
  return useCallback(async () => {
    await requestPin();                         // 1. the transaction PIN (checked by our server)
    const wallet = wallets.find((w) => w.address === me?.wallet_address);
    if (!wallet) throw new Error('Wallet not ready');
    const { nonce, message } = await api<{ nonce: string; message: string }>('/auth/step-up');
    const { signature } = await signMessage({ message: new TextEncoder().encode(message), wallet });
    await api('/auth/step-up', { method: 'POST', body: JSON.stringify({ nonce, signature: btoa(String.fromCharCode(...signature)) }) });
  }, [wallets, me, signMessage]);
}
