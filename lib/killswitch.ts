import { env } from '@/lib/env';
import { query } from '@/lib/db';
import { memo } from '@/lib/mcache';
import { ZyvaError } from '@/types';

/** Kill switches: global, per feature (trading, withdrawals) and per token. DB row enabled=true means OFF. */
export async function assertFeatureOn(feature: 'trading' | 'withdrawals', mint?: string): Promise<void> {
  if (feature === 'trading' && !env.tradingEnabled) throw new ZyvaError('FEATURE_DISABLED', 'Trading is temporarily disabled', 503);
  if (feature === 'withdrawals' && !env.withdrawalsEnabled) throw new ZyvaError('FEATURE_DISABLED', 'Withdrawals are temporarily disabled', 503);
  const keys = ['global', feature, ...(mint ? [`token:${mint}`] : [])];
  // answered from memory for 3 s: a switch flipped in the admin takes effect within seconds, without a database trip on every trade
  const rows = await memo(`ks:${keys.join('|')}`, 3000, () => query<{ key: string; reason: string | null }>(
    'SELECT key, reason FROM kill_switches WHERE enabled = TRUE AND key = ANY($1)',
    [keys],
  ));
  if (rows.length) {
    const isToken = rows.some((r) => r.key.startsWith('token:'));
    throw new ZyvaError(isToken ? 'TOKEN_BLOCKED' : 'FEATURE_DISABLED', rows[0].reason ?? 'Temporarily disabled', 503);
  }
}
