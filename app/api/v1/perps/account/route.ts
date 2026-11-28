import { route, json } from '@/lib/api/http';
import { getAccount } from '@/lib/perps/service';

export const GET = route({ ratePerSec: 6, name: 'perps-account' }, async ({ user }) => json(await getAccount(user.id)));
