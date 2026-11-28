import type { Metadata } from 'next';
import { ProfileView } from '@/components/social/ProfileView';
import { one } from '@/lib/db';

// Server-rendered metadata; ONLY public profiles leak anything into link previews.
export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const u = await one<{ handle: string; privacy_mode: string }>('SELECT handle, privacy_mode FROM users WHERE handle=$1', [handle]).catch(() => null);
  if (!u || u.privacy_mode !== 'public') return { title: 'Trader', robots: { index: false } };
  return { title: `@${u.handle} on Zyva`, description: `Verified on-chain PnL and trades from @${u.handle}.` };
}

export default async function ProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <ProfileView handle={handle} />;
}
