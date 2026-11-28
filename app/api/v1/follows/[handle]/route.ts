import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const DELETE = route<{ handle: string }>({}, async ({ user, params }) => {
  await query(`DELETE FROM follows WHERE follower_id=$1 AND followee_id=(SELECT id FROM users WHERE handle=$2)`, [user.id, params.handle]);
  return json({ ok: true });
});
