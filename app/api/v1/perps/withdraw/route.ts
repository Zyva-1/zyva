import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { confirmWithdraw, prepareWithdraw } from '@/lib/perps/service';

/** POST {amount}: get the message to sign. PUT {amount,time,signature}: send it. Money only ever goes to the user's own Zyva wallet. */
export const POST = route({ ratePerSec: 2, name: 'perps-withdraw' }, async ({ req, user }) => json(await prepareWithdraw(user.id, z.object({ amount: z.number().positive().finite() }).parse(await req.json()).amount)));
const Put = z.object({ amount: z.string().regex(/^\d+(\.\d{1,2})?$/), time: z.number().int(), signature: z.string() });
export const PUT = route({ ratePerSec: 2, name: 'perps-withdraw-confirm' }, async ({ req, user }) => json(await confirmWithdraw(user.id, Put.parse(await req.json()))));
