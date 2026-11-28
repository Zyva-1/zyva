import { route, json } from '@/lib/api/http';
import { evmReceiptStatus, isEvmChain } from '@/lib/chains/evm';
import { ZyvaError } from '@/types';

/** Lets the browser wait for an approval to be mined before it sends the swap. */
export const GET = route({ ratePerSec: 5, name: 'swap-tx-status' }, async ({ req }) => {
  const u = new URL(req.url);
  const chain = u.searchParams.get('chain') ?? '', hash = u.searchParams.get('hash') ?? '';
  if (!isEvmChain(chain) || !/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new ZyvaError('INVALID_REQUEST', 'Bad request', 400);
  return json({ status: await evmReceiptStatus(chain, hash).catch(() => 'pending') });
});
