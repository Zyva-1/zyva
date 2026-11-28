import { describe, expect, it } from 'vitest';
import { canViewProfile, feedVisible, tradeVisibleAt } from '@/lib/social/privacy';

describe('privacy', () => {
  it('owner always sees', () => {
    for (const m of ['public', 'followers', 'private'] as const) expect(canViewProfile(m, { isOwner: true, isFollower: false })).toBe(true);
  });
  it('public visible to anyone', () => expect(canViewProfile('public', { isOwner: false, isFollower: false })).toBe(true));
  it('followers-only needs a follow', () => {
    expect(canViewProfile('followers', { isOwner: false, isFollower: false })).toBe(false);
    expect(canViewProfile('followers', { isOwner: false, isFollower: true })).toBe(true);
  });
  it('private is hidden even from followers', () => {
    expect(canViewProfile('private', { isOwner: false, isFollower: true })).toBe(false);
    expect(feedVisible('private', true)).toBe(false);
  });
  it('feed shows followed traders only', () => {
    expect(feedVisible('public', false)).toBe(false);
    expect(feedVisible('public', true)).toBe(true);
    expect(feedVisible('followers', true)).toBe(true);
  });
  it('trade delay hides recent trades from others', () => {
    const now = new Date('2026-11-05T12:00:00Z');
    const t = new Date('2026-11-05T11:58:00Z'); // 2 min ago
    expect(tradeVisibleAt(t, 300, false, now)).toBe(false);
    expect(tradeVisibleAt(t, 60, false, now)).toBe(true);
    expect(tradeVisibleAt(t, 300, true, now)).toBe(true);
    expect(tradeVisibleAt(t, 0, false, now)).toBe(true);
  });
});
