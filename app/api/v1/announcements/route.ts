import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

/** Active site-wide banners (maintenance, incidents). Public. */
export const GET = route({ auth: false }, async () =>
  json({ items: await query(`SELECT id, message, level FROM announcements WHERE active ORDER BY id DESC LIMIT 3`) }));
