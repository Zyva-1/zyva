import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { buildPortfolio } from '@/lib/portfolio';
import { ZyvaError } from '@/types';

export const GET = route({}, async ({ user }) => {
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [user.id]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
  return json(await buildPortfolio(user.id, w.address));
});
