import type { PrivacyMode } from '@/types';

/**
 * Privacy is enforced server-side on EVERY read path (profile, feed, trade tape).
 * A private profile is genuinely hidden: callers should respond 404 so existence is not revealed.
 */
export function canViewProfile(mode: PrivacyMode, v: { isOwner: boolean; isFollower: boolean }): boolean {
  if (v.isOwner) return true;
  if (mode === 'public') return true;
  if (mode === 'followers') return v.isFollower;
  return false;
}

/** Trade delay protects traders from being front-run: followers only see trades older than the delay. */
export function tradeVisibleAt(createdAt: Date, delaySec: number, isOwner: boolean, now = new Date()): boolean {
  if (isOwner || delaySec <= 0) return true;
  return now.getTime() - createdAt.getTime() >= delaySec * 1000;
}

/** Feed visibility: private never shows; followers-only shows to followers; public shows to followers of the trader. */
export function feedVisible(mode: PrivacyMode, isFollower: boolean): boolean {
  if (mode === 'private') return false;
  return isFollower; // the feed is "people you follow"
}
