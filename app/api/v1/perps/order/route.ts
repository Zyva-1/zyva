import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { openPosition } from '@/lib/perps/service';
import { once } from '@/lib/api/dedupe';

const Body = z.object({ coin: z.string().min(1).max(20), isBuy: z.boolean(), marginUsd: z.number().positive().finite().max(100000), leverage: z.number().int().min(1).max(50) });
export const POST = route({ ratePerSec: 2, name: 'perps-order' }, async ({ req, user }) => { const b = Body.parse(await req.json()); return json(await once(user.id, 'perps-order', b, () => openPosition(user.id, b))); });
