import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { closePosition } from '@/lib/perps/service';
import { once } from '@/lib/api/dedupe';

const Body = z.object({ coin: z.string().min(1).max(20), percent: z.number().int().min(1).max(100).default(100) });
export const POST = route({ ratePerSec: 2, name: 'perps-close' }, async ({ req, user }) => { const b = Body.parse(await req.json()); return json(await once(user.id, 'perps-close', b, () => closePosition(user.id, b.coin, b.percent))); });
