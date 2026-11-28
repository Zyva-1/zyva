import { z } from 'zod';
import { NextResponse } from 'next/server';
import { route, json } from '@/lib/api/http';
import { identityFromAuthToken } from '@/lib/privy/server';
import { issueTokens, upsertUserFromIdentity } from '@/lib/auth/users';
import { setAuthCookies } from '@/lib/auth/cookies';

const Body = z.object({ privyToken: z.string().min(10), ref: z.string().max(16).optional() });

/** Exchange a Privy auth token for a Zyva session (JWT 15 min + refresh 30 days). */
export const POST = route({ auth: false }, async ({ req }) => {
  const { privyToken, ref } = Body.parse(await req.json());
  const identity = await identityFromAuthToken(privyToken);
  const user = await upsertUserFromIdentity(identity, ref);
  const { access, refresh } = await issueTokens(user.id);
  const res = NextResponse.json({
    accessToken: access,
    user: { id: user.id, handle: user.handle, privacyMode: user.privacy_mode, needsPrivacyChoice: !user.privacy_set },
    wallet: { address: identity.solanaAddress },
  });
  setAuthCookies(res, access, refresh);
  return res;
});
