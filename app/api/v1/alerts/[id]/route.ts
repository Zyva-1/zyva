import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { deleteAlert } from '@/lib/alerts/engine';

export const DELETE = route<{ id: string }>({ ratePerSec: 5, name: 'alert-delete' }, async ({ user, params }) => {
  const id = z.string().uuid().parse(params.id);
  await deleteAlert(user.id, id);
  return json({ id, status: 'cancelled' });
});
