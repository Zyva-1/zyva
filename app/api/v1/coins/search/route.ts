import { route, json } from '@/lib/api/http';
import { searchCatalog } from '@/lib/wallet/catalog';

export const GET = route({ ratePerSec: 8, name: 'coin-search' }, async ({ req }) => {
  try { return json({ coins: await searchCatalog(new URL(req.url).searchParams.get('q') ?? '') }); }
  catch { return json({ coins: [] }); }
});
