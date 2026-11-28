import { PrivyClient } from '@privy-io/server-auth';
import { VersionedTransaction } from '@solana/web3.js';
import { env } from '@/lib/env';
import { ZyvaError } from '@/types';
import { PRIVY_EXTENDED } from '@/lib/wallet/assets';
import { cardanoAddress, dogecoinAddress, litecoinAddress } from '@/lib/wallet/derive';

/**
 * Wallet provider integration. We NEVER see or store a private key: Privy holds sharded/enclaved keys
 * and signs only inside the session-signer policy configured in the Privy dashboard
 * (allowlist: Jupiter program + Zyva fee account, max size). Anything outside it fails at Privy.
 */
const g = globalThis as unknown as { __privy?: PrivyClient };

export function privy(): PrivyClient {
  if (!g.__privy) {
    g.__privy = new PrivyClient(env.privyAppId, env.privyAppSecret, {
      walletApi: env.privyAuthKey ? { authorizationPrivateKey: env.privyAuthKey } : undefined,
    });
  }
  return g.__privy;
}

export interface PrivyIdentity {
  did: string;
  email: string | null;
  provider: string;
  solanaAddress: string | null;
  solanaWalletId: string | null;
  /** One address that works on every EVM network. Null until Privy has created it (older accounts get it at next sign-in). */
  evmAddress: string | null;
  evmWalletId: string | null;
  /** Wallets on the other chains (Bitcoin, Tron, TON, Sui, Aptos, XRP), by Zyva chain id. */
  others: { chainId: string; address: string; walletId: string | null }[];
}

/**
 * Litecoin and Dogecoin addresses come from the user's Bitcoin wallet key (same curve), and Cardano from an ed25519 wallet key
 * (TON first, then Sui, then Aptos). Nothing is created at Privy; we only work out the address from a public key Privy returns.
 */
function derivedWallets(accounts: any[]): PrivyIdentity['others'] {
  const embedded = accounts.filter((a) => a.type === 'wallet' && (a.walletClientType === 'privy' || a.connectorType === 'embedded'));
  const key = (a: any): string | null => a?.publicKey ?? a?.public_key ?? null;
  const out: PrivyIdentity['others'] = [];
  const add = (chainId: string, src: any, make: (k: string) => string) => {
    const k = key(src);
    if (!src || !k) return;
    try { out.push({ chainId, address: make(k), walletId: src.id ?? null }); }
    catch (e) { console.warn(`[wallets] could not derive a ${chainId} address`, (e as Error).message); }
  };
  const btc = embedded.find((a) => a.chainType === 'bitcoin-segwit');
  add('litecoin', btc, litecoinAddress);
  add('dogecoin', btc, dogecoinAddress);
  const ed = ['ton', 'sui', 'aptos'].map((t) => embedded.find((a) => a.chainType === t)).find((a) => key(a));
  add('cardano', ed, cardanoAddress);
  return out;
}

export function identityFromUser(did: string, user: { linkedAccounts: unknown[] }): PrivyIdentity {
  let email: string | null = null;
  let provider = 'email';
  let solanaAddress: string | null = null;
  let solanaWalletId: string | null = null;
  let evmAddress: string | null = null;
  let evmWalletId: string | null = null;
  const others: PrivyIdentity['others'] = [];
  for (const a of user.linkedAccounts as any[]) {
    if (a.type === 'email') email = a.address;
    if (a.type === 'google_oauth') { provider = 'google'; email = a.email ?? email; }
    const embedded = a.type === 'wallet' && (a.walletClientType === 'privy' || a.connectorType === 'embedded');
    if (embedded && a.chainType === 'solana') { solanaAddress = a.address; solanaWalletId = a.id ?? null; }
    else if (embedded && a.chainType === 'ethereum') { evmAddress = String(a.address).toLowerCase(); evmWalletId = a.id ?? null; }
    else if (embedded && PRIVY_EXTENDED[a.chainType]) others.push({ chainId: PRIVY_EXTENDED[a.chainType], address: String(a.address), walletId: a.id ?? null });
  }
  others.push(...derivedWallets(user.linkedAccounts as any[]));
  return { did, email, provider, solanaAddress, solanaWalletId, evmAddress, evmWalletId, others };
}

export async function identityFromAuthToken(token: string): Promise<PrivyIdentity> {
  const claims = await privy().verifyAuthToken(token).catch(() => {
    throw new ZyvaError('UNAUTHENTICATED', 'Invalid Privy auth token', 401);
  });
  return identityFromUser(claims.userId, await privy().getUser(claims.userId));
}

/** Sign a built + simulated Solana tx. Returns the signed tx. Throws if the session policy rejects it. */
export async function signSolanaTransaction(walletId: string, tx: VersionedTransaction): Promise<VersionedTransaction> {
  // Privy bundles its own @solana/web3.js copy, so cross the boundary as bytes rather than types.
  const res = await privy().walletApi.solana.signTransaction({ walletId, transaction: tx as any });
  const bytes = (res.signedTransaction as any).serialize() as Uint8Array;
  return VersionedTransaction.deserialize(bytes);
}
