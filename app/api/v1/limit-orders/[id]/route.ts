import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { cancelLimitOrder } from '@/lib/limit/engine';

export const DELETE = route<{ id: string }>({ ratePerSec: 5, name: 'limit-cancel' }, async ({ user, params }) => {
  const id = z.string().uuid().parse(params.id);
  await cancelLimitOrder(user.id, id);
  return json({ id, status: 'cancelled' });
});
