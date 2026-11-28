function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}
const opt = (name: string, d = ''): string => process.env[name] ?? d;

export const env = {
  get databaseUrl() { return req('DATABASE_URL'); },
  get redisUrl() { return opt('REDIS_URL'); },
  get jwtSecret() { return req('JWT_SECRET'); },
  /** Extra secret mixed into every PIN hash so a stolen database alone cannot be used to guess 4-digit PINs. Defaults to the JWT secret. */
  get pinPepper() { return opt('PIN_PEPPER') || req('JWT_SECRET'); },
  get privyAppId() { return req('NEXT_PUBLIC_PRIVY_APP_ID'); },
  get privyAppSecret() { return req('PRIVY_APP_SECRET'); },
  get privyAuthKey() { return opt('PRIVY_AUTHORIZATION_PRIVATE_KEY'); },
  get solanaRpcUrl() { return req('SOLANA_RPC_URL'); },
  // quote-api.jup.ag was retired. With a key use api.jup.ag; without one, the free lite endpoint (rate-limited).
  get jupiterUrl() { return opt('JUPITER_API_URL') || (process.env.JUPITER_API_KEY ? 'https://api.jup.ag/swap/v1' : 'https://lite-api.jup.ag/swap/v1'); },
  get feeAccount() { return opt('ZYVA_FEE_ACCOUNT'); },
  get jupiterTokensUrl() { return opt('JUPITER_TOKENS_URL', 'https://lite-api.jup.ag/tokens/v2'); },
  get dexscreenerUrl() { return opt('DEXSCREENER_API_URL', 'https://api.dexscreener.com'); },
  get geckoUrl() { return opt('GECKOTERMINAL_API_URL', 'https://api.geckoterminal.com/api/v2'); },
  get rugcheckUrl() { return opt('RUGCHECK_API_URL', 'https://api.rugcheck.xyz/v1'); },
  get appUrl() { const u = opt('NEXT_PUBLIC_APP_URL', 'http://localhost:3000').trim().replace(/\/+$/, ''); return /^https?:\/\//i.test(u) ? u : `https://${u}`; },
  get adminEmails(): string[] { return opt('ZYVA_ADMIN_EMAILS').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean); },
  get vapidPublic() { return opt('NEXT_PUBLIC_VAPID_PUBLIC_KEY'); },
  get vapidPrivate() { return opt('VAPID_PRIVATE_KEY'); },
  get vapidSubject() { return opt('VAPID_SUBJECT', 'mailto:support@zyva.app'); },
  get resendKey() { return opt('RESEND_API_KEY'); },
  get emailFrom() { return opt('EMAIL_FROM', 'Zyva <noreply@zyva.app>'); },
  get tradingEnabled() { return opt('FEATURE_TRADING', 'true') === 'true'; },
  // Perpetuals (Hyperliquid)
  get hlUrl() { return opt('HL_API_URL', 'https://api.hyperliquid.xyz'); },
  get hlMainnet() { return !/testnet/i.test(opt('HL_API_URL', 'https://api.hyperliquid.xyz')); },
  get hlBridge() { return opt('HL_BRIDGE_ADDRESS', '0x2Df1c51E09aECF9cacB7bc98cB1742757f163dF7'); },
  /** Referral program: share of Zyva's fee given to the inviter, how long it lasts, and the smallest payout. */
  get referralRateBps() { return Math.max(0, Math.min(5000, Math.round(Number(opt('REFERRAL_RATE_BPS', '2000')) || 0))); },
  get referralMonths() { return Math.max(1, Math.min(120, Math.round(Number(opt('REFERRAL_MONTHS', '12')) || 12))); },
  get referralMinPayoutUsd() { return Math.max(0.5, Number(opt('REFERRAL_MIN_PAYOUT_USD', '1')) || 1); },
  get perpsKeySecret() { return opt('PERPS_KEY_SECRET'); },
  get perpsBuilder() { return opt('ZYVA_PERPS_BUILDER_ADDRESS'); },
  /** Zyva's fee on each perp trade, in tenths of a basis point (50 = 0.05%). Hyperliquid caps it at 100 (0.1%). */
  get perpsBuilderFee() { return Math.max(0, Math.min(100, Math.round(Number(opt('ZYVA_PERPS_BUILDER_FEE', '50')) || 0))); },
  get perpsMaxLeverage() { return Math.max(1, Math.min(50, Math.round(Number(opt('PERPS_MAX_LEVERAGE', '10')) || 10))); },
  get perpsEnabled() { return opt('FEATURE_PERPS', 'true') === 'true' && Boolean(opt('PERPS_KEY_SECRET')) && (this.perpsBuilderFee === 0 || /^0x[0-9a-fA-F]{40}$/.test(opt('ZYVA_PERPS_BUILDER_ADDRESS'))); },
  get withdrawalsEnabled() { return opt('FEATURE_WITHDRAWALS', 'true') === 'true'; },
};
