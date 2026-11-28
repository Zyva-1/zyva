import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { cancelOrder } from '@/lib/perps/service';

const Body = z.object({ coin: z.string().min(1).max(20), oid: z.number().int().positive() });
export const POST = route({ ratePerSec: 3, name: 'perps-cancel' }, async ({ req, user }) => { const b = Body.parse(await req.json()); return json(await cancelOrder(user.id, b.coin, b.oid)); });
