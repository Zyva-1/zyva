import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { reconcileFees } from '@/lib/fees/reconcile';

/** Fee reconciliation report for the last N days (default 7). */
export const GET = adminRoute('support', async ({ req }) => {
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 7));
  return json({ days, ...(await reconcileFees(days)) });
});
