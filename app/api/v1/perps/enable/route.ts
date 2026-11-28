import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { confirmEnable, prepareEnable } from '@/lib/perps/service';

/** POST: get the two messages the user's wallet must sign. PUT: send the signatures back. */
export const POST = route({ ratePerSec: 2, name: 'perps-enable' }, async ({ user }) => json(await prepareEnable(user.id)));
const Sigs = z.object({ approveAgent: z.string(), approveBuilderFee: z.string().optional() });
export const PUT = route({ ratePerSec: 2, name: 'perps-enable-confirm' }, async ({ req, user }) => json(await confirmEnable(user.id, Sigs.parse(await req.json()))));
