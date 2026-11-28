# Zyva (MVP)

Social crypto trading web app — Solana only, web only. Next.js (App Router) + TypeScript + Tailwind + Postgres + Redis.
Spec: `CONTEXT.md` (build brief). Money rules: simulate before signing, quoted fee == charged fee, append-only ledger.

## Run it locally

```bash
cp .env.example .env.local        # fill in the values (see below)
docker compose up -d              # Postgres + Redis
npm install --legacy-peer-deps
npm run migrate                   # applies migrations/*.sql
npm run dev                       # web app on http://localhost:3000
npm run worker                    # SECOND terminal: deposits, order tracking, withdrawals, nightly PnL recompute
npm test                          # fee / PnL / state-machine / guard / privacy tests
```

## One-time setup you must do (cannot be done from code)

1. **Privy** (dashboard.privy.io): create an app, enable Email + Google login, enable Solana embedded wallets.
   Put `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` in `.env.local`.
2. **Session signer (one-tap trading)**: in Privy, create an authorization key / key quorum, put its id in
   `NEXT_PUBLIC_PRIVY_SIGNER_ID` and the private key in `PRIVY_AUTHORIZATION_PRIVATE_KEY`. Create a **policy** that allows only the
   Jupiter program (`JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4`), ComputeBudget/System/Token/ATA programs, transfers to `ZYVA_FEE_ACCOUNT`,
   and a max size; put its id in `NEXT_PUBLIC_PRIVY_POLICY_ID`.
3. **Fee account**: set `ZYVA_FEE_ACCOUNT` to a (multisig) wallet. **Create its USDC token account** (ATA) before launch —
   USDC-paid fees transfer into it and simulation will fail if it is missing.
4. **Helius**: `SOLANA_RPC_URL`. Upgrade to the Developer plan before any real-money testing (free tier = 1 tx/sec).
5. **Jupiter**: `JUPITER_API_URL` defaults to `https://lite-api.jup.ag/swap/v1` (set `JUPITER_API_KEY` if you use the keyed endpoint).
   Confirm the current base URL in Jupiter's docs.

## Admin, notifications and growth features (added after MVP core)

- **Admin panel** at `/admin` (staff only; everyone else gets a 404). Overview stats, user search/suspend/role, order inspector with full state history, withdrawal cancel (held/pending only), kill switches (global / trading / withdrawals / per-token), fee-schedule publishing (validated, future-dated, append-only), site banners, and an append-only audit log. Every admin action requires a reason and is audited.
  - First admin: put your login email in `ZYVA_ADMIN_EMAILS` (comma-separated). That account becomes `admin` on next login. Admins can then promote `support` staff (read + suspend only).
- **Real-time**: `/api/v1/stream` (Server-Sent Events) pushes notifications and order status changes; the UI shows toasts, a bell dropdown and confetti on profitable closes.
- **Notifications**: in-app, web push (set the VAPID keys; generate with `npx web-push generate-vapid-keys`) and optional email for money events (Resend). Per-user preferences in Settings. Delivery runs in the worker (`npm run worker`).
- **Leaderboard** (`/leaderboard`): public profiles only, >= 3 closed trades, realized PnL only.
- **Share cards**: 1200x630 PnL image per trade at `/api/v1/share/:orderId` (owner only, no wallet shown).
- **Invites** (`/rewards`): referral link, signup + first-trade counts. No cash rewards are implemented; decide the reward policy before adding any payout.
- Migrations `004` (admin/notifications/growth) and `005` (follower-buy email alerts + instant NOTIFY delivery) add the tables. Run `npm run migrate`.

## Deploy notes

- Web app: Vercel is fine. The **worker is not serverless** — run `npm run worker` on Railway / Fly / a small VM.
- Order tracking also runs right after submit (`after()` in `POST /api/v1/orders`); the worker is the safety net.
- Kill switches: set `FEATURE_TRADING=false` / `FEATURE_WITHDRAWALS=false`, or insert rows in `kill_switches`
  (`global`, `trading`, `withdrawals`, `token:<mint>`, `enabled = true` means OFF).

## Where things live

| Area | Path |
| --- | --- |
| Fee engine (pure, versioned) | `lib/fees/engine.ts` |
| PnL engine (avg cost, own fills only) | `lib/pnl/engine.ts` |
| Order state machine | `lib/orders/state-machine.ts` |
| Quote -> build -> simulate -> sign -> submit | `lib/orders/quote.ts`, `lib/orders/execute.ts` |
| Fill decode, ledger, positions, feed | `lib/orders/track.ts` |
| Pre-sign instruction guard | `lib/solana/guard.ts` |
| Risk badge / hard block | `lib/safety/risk.ts` |
| Deposits watcher | `lib/deposits/watcher.ts` |
| Privacy rules | `lib/social/privacy.ts` |
| Schema | `migrations/*.sql` |

## Demo mode (see the whole app with no keys or services)

```bash
npm install --legacy-peer-deps
npm run demo          # opens on http://localhost:3000
```

Demo mode (`NEXT_PUBLIC_DEMO=1`) replaces the backend with in-browser sample data: you are signed in as a sample admin, can browse every page (including `/admin`), run a fake buy/sell, follow traders and toggle kill switches. Nothing touches a wallet, database or network. It is for looking and feel only; unset the variable (or use `npm run dev`) for the real app.
