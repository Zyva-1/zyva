import { route, json } from '@/lib/api/http';
import { history } from '@/lib/perps/service';

export const GET = route({ ratePerSec: 3, name: 'perps-history' }, async ({ user }) => json({ items: await history(user.id) }));
