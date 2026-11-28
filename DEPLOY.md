# Putting Zyva live

Two things must run all the time, both using the SAME database, Redis and environment variables:

1. **Web app** on Vercel.
2. **Worker** (`npm run worker`) on an always-on host (Railway, Render, Fly.io or a VPS). It confirms trades, withdrawals and swaps, detects deposits and sends alerts. Vercel cannot run it.

## 1. Accounts to create
Neon (Postgres, pick the region closest to your Vercel region), Upstash (Redis, **required** on Vercel: PINs, step-up approvals and duplicate-click protection live there), Helius (Solana RPC), Privy (production app), Resend (email), a worker host.

## 2. Environment variables
Copy everything in `.env.example` into Vercel (Project, Settings, Environment Variables) and into the worker host. Must be set:
`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `PIN_PEPPER`, `NEXT_PUBLIC_APP_URL` (your real https address, set BEFORE the first build), `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `PRIVY_AUTHORIZATION_PRIVATE_KEY`, `NEXT_PUBLIC_PRIVY_POLICY_ID`, `NEXT_PUBLIC_PRIVY_SIGNER_ID`, `SOLANA_RPC_URL`, `HELIUS_WEBHOOK_SECRET`, `ZYVA_FEE_ACCOUNT`, `ZYVA_ADMIN_EMAILS`, `RESEND_API_KEY`, `PERPS_KEY_SECRET`.
Launch values: `WITHDRAWAL_HOLD_HOURS=0`, `MIN_TRADE_USD=5`, a small `WITHDRAW_DAILY_LIMIT_USD` at first.
Back up `PERPS_KEY_SECRET` and `PIN_PEPPER` somewhere safe. Losing or changing them breaks users' perps keys / PINs.
`NEXT_PUBLIC_*` values are baked in at build time: change one, redeploy.

## 3. Database
Run once against the production database: `DATABASE_URL=<prod> npm run migrate` (applies migrations through 021).

## 4. Vercel
Import the repo, framework Next.js, defaults for build/output. Add the variables, deploy, then add your domain. Keep the project in a region near the database.

## 5. Privy
Add the production domain to allowed origins. Run `npx tsx scripts/add-pump-rule.ts` against the production Privy app.

## 6. Wallets
- Send ~0.01 SOL to `ZYVA_FEE_ACCOUNT`.
- Admin, Referrals, Create payout wallet. Fund it with USDC plus ~0.01 SOL so you can release referral payouts.

## 7. Check
`npm run doctor` with the production variables must say READY.
Legal: replace the draft Terms, Privacy and Support text with wording reviewed by a qualified lawyer BEFORE real users.

## First live day
Make a $5 buy, a $5 sell, a $2 withdrawal, a small perps trade, and release one referral payout yourself. Watch Admin, Transactions. The admin kill switches stop trading or withdrawals instantly.
