import { route, json } from '@/lib/api/http';
import { syncWallets } from '@/lib/auth/users';

/** Called by the app after it creates wallets on more chains, so their addresses are stored and show up in Deposit. */
export const POST = route({ ratePerSec: 1, name: 'wallet-sync' }, async ({ user }) => json({ ok: true, wallets: await syncWallets(user.id) }));
