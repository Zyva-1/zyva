import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

/** The newest traders who made their profile public, so the Social page is never empty. Private profiles are never listed. */
export const GET = route({ ratePerSec: 2, name: 'traders-new' }, async ({ user }) => {
  const items = await query(
    `SELECT u.handle, u.created_at,
            (SELECT count(*)::int FROM fills f WHERE f.user_id = u.id) AS trades,
            EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = u.id) AS is_following
       FROM users u
      WHERE u.status = 'active' AND u.privacy_mode = 'public' AND u.id <> $1
      ORDER BY u.created_at DESC LIMIT 12`, [user.id]);
  return json({ items });
});
