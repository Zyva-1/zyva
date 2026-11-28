import { route, json } from '@/lib/api/http';
import { coinNetworks } from '@/lib/wallet/catalog';
import { ZyvaError } from '@/types';

export const GET = route({ ratePerSec: 8, name: 'coin-networks' }, async ({ req }) => {
  const c = await coinNetworks(new URL(req.url).searchParams.get('id') ?? '').catch(() => null);
  if (!c) throw new ZyvaError('NOT_FOUND', 'Could not load this coin right now. Try again.', 404);
  return json(c);
});
