import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

/** Find traders by handle. Private profiles are never listed. */
export const GET = route({}, async ({ req }) => {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().replace(/^@/, '').slice(0, 30);
  if (q.length < 2) return json({ items: [] });
  const items = await query(
    `SELECT u.handle, u.created_at,
            (SELECT count(*)::int FROM fills f WHERE f.user_id = u.id) AS trades
       FROM users u
      WHERE u.status = 'active' AND u.privacy_mode <> 'private' AND u.handle ILIKE $1
      ORDER BY (lower(u.handle) = lower($2)) DESC, trades DESC LIMIT 20`, [`${q.replace(/[%_]/g, '')}%`, q]);
  return json({ items });
});
