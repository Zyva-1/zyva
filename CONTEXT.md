# Zyva — Build Brief / Agent Context

> Drop this file at the repo root (as `CONTEXT.md`, `AGENTS.md` or `CLAUDE.md`) so any AI agent
> working in this project reads it first. It is the single source of truth for what we are
> building, what is in scope, and the order to build it in.

---

## 0. TL;DR for the agent

You are building **Zyva**, a social crypto trading web app. Users sign up with email or Google,
get a non-custodial embedded wallet, deposit SOL or USDC, buy and sell Solana tokens in one tap,
and see their PnL and other traders' performance.

- **MVP scope: Solana only, web only.** Do not build multi-chain, perps, or native mobile apps.
- **MVP deadline: Wednesday, 11 November 2026.**
- **Stack: Next.js (App Router) + TypeScript + Tailwind + Postgres + Redis.**
- Lean on **Jupiter** for swap routing, **Privy** for wallets, **DexScreener/GeckoTerminal**
  for market data. Do not build routing, key management, or an indexer from scratch for the MVP.
- Money is handled here. **Correctness beats features.** Never ship a trade path that is not
  simulated before signing, and never charge a fee that differs from the quoted fee.

---

## 1. Product overview

Zyva is a social trading platform for discovering, tracking and trading crypto assets across
multiple chains, with perpetual futures planned for later. The defining combination is:

1. Fast, low-fee trading
2. Smart-wallet discovery (what profitable wallets are quietly buying)
3. Social trading (follow traders, see their verified performance)

The full product spans 3 phases. **This brief covers the MVP only**, which is a narrow slice of
Phase 1. Everything else is listed in Section 11 so you know what not to design yourself into a
corner on.

### Core navigation (full product)

Home · Trending · Trade · Perps · Watchlist · Social · Leaderboard · Wallet

### MVP navigation

Home (portfolio) · Trending · Trade · Watchlist · Profile/Social · Wallet

---

## 2. MVP scope — build exactly this

### In scope

| Area | Requirement |
| --- | --- |
| Auth | Email OTP and Google login via Privy. One user = one Solana wallet. |
| Wallet | Embedded non-custodial wallet created at signup. Session signing for trades. |
| Deposits | SOL, USDC, USDT on Solana. Show address + QR. Detect, confirm, notify. |
| Withdrawals | To an external Solana address, with 2FA step-up and address validation. |
| Trading | One-tap buy/sell any Solana SPL token via Jupiter. Preset amounts. Slippage control. |
| Fees | Tiered Zyva fee taken in the same transaction. Full fee breakdown on every quote. |
| Token pages | Price, market cap, liquidity, 24h volume, price change, chart, risk badge, recent trades. |
| Search | By token name, symbol or mint address. |
| Trending | Trending tokens list (from market-data API for MVP, not our own indexer). |
| Watchlist | Add/remove tokens, live prices, up to 200 tokens. |
| Portfolio | Holdings, realized and unrealized PnL, transaction history. |
| Social (basic) | Public profile with realized PnL, win rate, trade count, recent trades. Follow/unfollow. Simple activity feed. |
| Privacy | Public / Followers only / Private per user. Default is a prompt at onboarding. |

### Explicitly OUT of scope for the MVP

Base, Ethereum, BNB, Tron, Sui · perpetual futures · native iOS/Android apps · smart-wallet
intelligence engine · PnL leaderboard · price and wallet alerts · advanced trader analytics ·
limit or DCA orders · fiat on-ramps · copy-trading automation · a native token.

---

## 3. Tech stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js (App Router), TypeScript | SSR for token pages and public profiles (shareable, SEO) |
| Styling | Tailwind CSS | Mobile-first; the MVP is a responsive web app, not a desktop app |
| Server state | TanStack Query | |
| Client state | Zustand | Trade panel, UI state |
| Charts | TradingView Lightweight Charts | Free, fast candlesticks |
| Database | PostgreSQL | Users, orders, fills, ledger, positions, follows |
| Cache / pub-sub | Redis | Prices, quotes, sessions, rate limits, WS fan-out |
| Realtime | WebSocket (one authenticated connection) | Prices, order status, balances, feed |
| Wallets | Privy (embedded MPC/TEE) | Free to 499 monthly active users |
| RPC | Helius (Solana) | Free tier for dev; **upgrade to Developer $49/mo before real testing** |
| Swap routing | Jupiter | Free API, includes a platform-fee feature |
| Market data | DexScreener (prices, trending) + GeckoTerminal (OHLCV charts) | Both free, no API key |
| Token safety | RugCheck + GoPlus free APIs | Drives the risk badge |
| Hosting | Vercel | |
| Errors | Sentry | |

### Why these, so you do not "improve" them by accident

- **Jupiter, not custom routing.** Routing across Raydium/Orca/Meteora is months of work and
  Jupiter already does it better. Use its platform-fee parameter to take the Zyva fee.
- **Privy, not self-managed keys.** We must stay non-custodial and still allow one-tap trading.
  Privy's session signers are what make that possible. Never store or handle a raw private key
  in our backend.
- **DexScreener/GeckoTerminal, not our own indexer, for the MVP.** Our own indexer is needed for
  smart-wallet intelligence in Phase 2. It is not needed to ship the MVP and would blow the date.
  **Exception:** PnL cost basis must come from our own recorded fills, never from a price API.

---

## 4. Architecture

```
Browser (Next.js app)
   |  REST /api/v1/*        WebSocket /api/ws
   v
Next.js API routes / BFF  — auth, rate limits, idempotency
   |
   +-- Quote & Order service   -> Jupiter + Helius (build, simulate, sign, submit, track)
   +-- Fee engine              -> tier lookup, fee leg, versioned schedules
   +-- Wallet & deposits       -> Privy, deposit watcher, withdrawals
   +-- Portfolio & PnL         -> avg-cost PnL from our own fills
   +-- Social                  -> profiles, follows, feed
   |
   +-- PostgreSQL (system of record)   +-- Redis (prices, quotes, sessions)
```

Rules that must hold:

1. **Only the execution layer touches the chain.** Product code never calls RPC directly.
2. **Every state-changing endpoint is idempotent** (`Idempotency-Key` header, stored 24h).
   A retried tap must never double-trade.
3. **Simulate before signing, always.** If simulation fails, nothing is signed and the user gets
   a readable error.
4. **The shadow ledger is append-only.** Every deposit, trade, fee and withdrawal we initiate is
   recorded and reconciled against chain state.

---

## 5. Trade lifecycle (the most important flow in the app)

```
1. Client requests a quote
   POST /api/v1/quotes { tokenIn, tokenOut, amount, side, slippageBps }
   -> Jupiter quote + fee engine -> return route, estOut, priceImpact, zyvaFee, networkFee,
      expiresAt (10s on Solana)

2. User taps Buy/Sell
   POST /api/v1/orders { quoteId, idempotencyKey }
   -> re-validate quote (not expired, price moved < slippage)
   -> risk checks (token not blocked, size >= $5 min, honeypot check)
   -> check Privy session policy

3. Build transaction (Jupiter swap instructions + Zyva fee leg, one atomic tx)

4. Simulate. On revert / unexpected balance change -> reject, sign nothing.

5. Privy signs under the session policy.

6. Submit with priority fee. Retry with escalating priority fee up to a cap for 30s.

7. Track: decode the confirmed tx, write the fill (actual amountIn/Out, fee taken, gas paid),
   emit trade.filled.

8. Consumers update: positions, PnL, feed, notifications.
```

**Order states:** `quoted -> submitted -> confirmed -> finalized`, plus `rejected` (pre-sign),
`failed` (on-chain revert), `expired` (not landed in time). Persist every transition with a
timestamp — we need these for latency metrics.

---

## 6. Fee engine (get this exactly right)

The Zyva fee is a percentage of the trade's USD notional, by tier, taken inside the swap
transaction, shown separately from network and route costs. Implement it as a **pure, versioned
function** so quotes, receipts and accounting can never disagree.

| Tier | Notional (USD) | Fee |
| --- | --- | --- |
| T1 | 5.00 ≤ n < 50.00 | 0.50% |
| T2 | 50.00 ≤ n < 250.00 | 0.40% |
| T3 | 250.00 ≤ n < 1,000.00 | 0.30% |
| T4 | 1,000.00 ≤ n < 5,000.00 | 0.25% |
| T5 | n ≥ 5,000.00 | 0.20% |

- Boundaries are **lower-inclusive**: a $50.00 trade pays 0.40%.
- Trades under $5.00 are rejected with a minimum-size error.
- Tiers live in a `fee_schedules` table with `effective_from` — never hardcode them.
- Notional = USD value of the **input** token for buys, **output** token for sells, priced at
  quote time. The rate is locked with the quote.
- **Buys:** fee from the input asset (SOL/USDC) before the swap.
  **Sells:** fee from the output asset after the swap (so we collect in liquid assets, not in
  the memecoin being sold).
- Every fill stores `fee_schedule_version`, `tier`, `rate_bps`, `fee_amount`, `fee_asset`,
  `fee_usd`.

### Disclosure — four separate lines on every quote and receipt

| Line | Source |
| --- | --- |
| Zyva fee | Fee engine |
| Network fee | Solana priority fee + rent estimate |
| Price impact | Jupiter route |
| Max slippage | User setting |

The Zyva fee line is always visible, not hidden behind an expander.

---

## 7. PnL engine

All performance numbers come from one engine, computed from our own recorded on-chain fills.
Profiles, portfolio and (later) the leaderboard must never disagree.

- **Cost basis:** weighted average cost per (wallet, token), in USD at execution price.
  Tokens transferred in from outside Zyva are priced at market at transfer time and flagged
  `external basis`.
- **Realized PnL** on a sell = (sell price − avg cost) × qty sold − Zyva fee − network fee.
- **Unrealized PnL** = (current price − avg cost) × qty held. Display only. **Never used for
  ranking.**
- **Return %** for a period = realized PnL ÷ cost basis of positions closed in that period.
- **Win rate** = closed positions with positive realized PnL ÷ all closed positions. A position
  counts as closed when holdings fall below 1% of peak size.
- Runs incrementally on each `trade.filled`, with a nightly full recompute to catch drift.

---

## 8. Data model (MVP subset)

Amounts are `NUMERIC(78,0)` base units plus a `decimals` reference. USD values are
`NUMERIC(24,8)`. Timestamps UTC.

| Table | Key columns |
| --- | --- |
| `users` | id, handle, email, auth_provider, privacy_mode, created_at, status |
| `wallets` | id, user_id, address, privy_wallet_id, type (embedded/external) |
| `tokens` | id, mint_address, symbol, name, decimals, risk_level, verified, blocked |
| `quotes` | id, user_id, token_in, token_out, amount_in, est_out, route, fee_bps, expires_at |
| `orders` | id, user_id, wallet_id, quote_id, side, status, slippage_bps, tx_hash, timestamps |
| `fills` | id, order_id, amount_in, amount_out, price_usd, fee_amount, fee_asset, fee_usd, gas_paid, fee_schedule_version, block_time |
| `fee_schedules` | id, version, tiers (jsonb), effective_from |
| `ledger_entries` | id, user_id, wallet_id, type, asset, amount, tx_hash, status |
| `positions` | user_id, token_id, qty, avg_cost_usd, realized_pnl_usd, opened_at, closed_at |
| `follows` | follower_id, followee_id, created_at (PK on both ids) |
| `watchlist_items` | user_id, token_id, sort_order |

Redis keys: `price:<mint>`, `quote:<id>`, `feed:<user_id>` (capped list),
`trend:<window>` (sorted set), `rl:<user_id>:<route>`.

---

## 9. API surface (MVP)

REST under `/api/v1`. Cursor pagination. RFC 7807 problem+json errors with stable codes:
`QUOTE_EXPIRED`, `SLIPPAGE_EXCEEDED`, `TOKEN_BLOCKED`, `BELOW_MIN_SIZE`, `SIMULATION_FAILED`,
`INSUFFICIENT_BALANCE`.

| Method & path | Purpose |
| --- | --- |
| `POST /auth/session` | Exchange Privy auth token for a Zyva session (JWT 15min + refresh) |
| `GET /tokens/search?q=` | Search by name, symbol, mint |
| `GET /tokens/{mint}` | Token detail, stats, risk badge |
| `GET /tokens/{mint}/candles?tf=` | OHLCV |
| `POST /quotes` | Quote with full fee breakdown |
| `POST /orders` | Execute a quote (needs `Idempotency-Key`) |
| `GET /orders/{id}` | Order status and fill |
| `GET /portfolio` | Balances, positions, realized + unrealized PnL |
| `GET /wallet/deposit-address?asset=` | Deposit address |
| `POST /wallet/withdrawals` | Withdraw (2FA step-up) |
| `GET /wallet/history` | Unified transaction history, CSV export |
| `GET /trending?window=` | Trending tokens |
| `GET /watchlist` · `POST` · `DELETE` | Manage watchlist |
| `GET /traders/{handle}` | Public profile and stats |
| `POST /follows` · `DELETE /follows/{id}` | Follow / unfollow |
| `GET /feed?cursor=` | Activity feed |

WebSocket channels: `prices:<mint>` (≤1 update/s per token), `trades:<mint>`, `orders:me`,
`balances:me`, `feed:me`, `trending`.

Rate limits: 10 quotes/s and 3 orders/s per user.

---

## 10. Build order (4 blocks, then release)

### Block 1 — Setup, login, wallets
Repo scaffold, Tailwind + design tokens, Postgres schema and migrations, Privy integration,
email/Google login, embedded wallet creation, session handling, protected routes, app shell and
navigation.
**Demo:** a user can sign up and see their wallet address.

### Block 2 — Deposits and trading
Helius RPC client, deposit address + QR screen (asset first, then network), deposit watcher with
confirmation status, balance display, Jupiter quote integration, **fee engine**, transaction
build + simulate + sign + submit + track, order state machine, trade panel with preset amounts
and slippage, fee breakdown UI, withdrawals with 2FA, transaction history.
**Demo:** a real buy and a real sell on mainnet with the correct fee collected.

### Block 3 — Discovery and profiles
Token search, token pages with chart and stats, risk badge from RugCheck/GoPlus, trending list,
watchlist with live prices, portfolio with PnL, **PnL engine**, public profiles, follow/unfollow,
activity feed, privacy settings.
**Demo:** browse, watch, follow, and see accurate PnL.

### Block 4 — Testing and fixes (5 days)
Closed testing with real but capped funds, fee reconciliation check, error-path testing
(expired quotes, failed sims, network congestion), mobile browser testing, performance pass,
Sentry wired up, bug fixes.

### Release — 11 November 2026

---

## 11. Phases after the MVP (do not build now, but do not block)

- **Rest of Phase 1:** Base, Ethereum, BNB Chain via a chain-adapter interface and a chain
  registry config table. Design the token/order tables with a `chain_id` column from day one so
  this is additive, not a migration nightmare.
- **Phase 2 — Social intelligence:** own swap indexer (Kafka + ClickHouse), smart-wallet
  qualification and scoring, quiet-accumulation detection, wallet clustering and
  anti-manipulation, PnL leaderboard, price and smart-wallet alerts, advanced analytics.
- **Phase 3 — Perpetuals:** one provider behind a `PerpsProvider` interface (Hyperliquid is the
  front-runner), collateral transfer, positions with TP/SL, liquidation price and funding
  display, geo-gating.

---

## 12. Non-functional targets

| Metric | Target |
| --- | --- |
| Quote latency | p95 < 400 ms |
| Tap to submitted | p95 < 800 ms |
| Tap to confirmed (Solana) | p95 < 2 s normal network |
| Price update to client | p95 < 1.5 s |
| Trade success rate | ≥ 98% (excluding user slippage rejects) |
| Fee charged vs quoted | 100% match |
| Ledger vs chain reconciliation | 0 unexplained mismatches |
| Web LCP on 4G | < 2.5 s on token and profile pages |

---

## 13. Security rules (non-negotiable)

- Mandatory transaction simulation before signing. Block on unexpected token approvals or
  balance changes outside the quoted route.
- Session-signer policy restricts server-initiated signing to whitelisted programs (Jupiter +
  the Zyva fee account) and a max size. Anything outside it needs fresh user confirmation.
- Withdrawals: always 2FA step-up, address format validation, 24h hold on first withdrawal to a
  new address, daily velocity limits.
- Key export: allowed, with step-up auth and a 24h email notification.
- Token risk engine: mint/freeze authority, honeypot sell simulation, top-holder concentration,
  liquidity lock. Hard-block confirmed honeypots.
- Secrets in the platform secret store. Never in env files committed to the repo, never in logs.
- Kill switches: global, per feature (trading, withdrawals) and per token.
- No raw private keys in our code or database, ever.

---

## 14. Environment variables

```
# Auth / wallets
NEXT_PUBLIC_PRIVY_APP_ID=
PRIVY_APP_SECRET=

# Solana
HELIUS_API_KEY=
SOLANA_RPC_URL=https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}

# Trading
JUPITER_API_URL=https://quote-api.jup.ag
ZYVA_FEE_ACCOUNT=            # fee collection address (multisig)
ZYVA_PLATFORM_FEE_BPS=       # per-tier, resolved by the fee engine

# Data
DEXSCREENER_API_URL=https://api.dexscreener.com
GECKOTERMINAL_API_URL=https://api.geckoterminal.com/api/v2

# Infra
DATABASE_URL=
REDIS_URL=
SENTRY_DSN=
NEXT_PUBLIC_APP_URL=
JWT_SECRET=
```

---

## 15. Suggested folder structure

```
/app
  /(auth)/login
  /(app)/home            portfolio overview
  /(app)/trending
  /(app)/trade/[mint]
  /(app)/watchlist
  /(app)/wallet
  /(app)/u/[handle]      public profile (SSR)
  /api/v1/...            route handlers
  /api/ws
/lib
  /fees                  fee engine (pure, versioned, heavily unit-tested)
  /pnl                   PnL engine
  /solana                RPC client, tx build/simulate/submit/track
  /jupiter               quote + swap integration
  /market-data           DexScreener + GeckoTerminal clients, caching
  /safety                RugCheck + GoPlus risk checks
  /privy                 wallet + session signing
  /db                    schema, migrations, queries
/components
  /trade                 trade panel, fee breakdown, amount presets
  /token                 chart, stats, risk badge, trade tape
  /social                profile card, feed item, follow button
  /ui                    primitives, design tokens
/types                   shared types
/tests                   fee engine, PnL engine, order state machine
```

---

## 16. Testing requirements

- **Unit tests at 90% line coverage on the fee engine and PnL engine.** These two decide money;
  nothing else matters as much.
- Order state machine tests covering every transition including failure paths.
- Integration tests against Solana devnet for the full trade path.
- Golden-file tests for swap decoding using real historical transactions.
- Manual checklist before release: expired quote, slippage exceeded, failed simulation,
  insufficient balance, wrong-network deposit attempt, withdrawal to an invalid address.

---

## 17. Definition of done for the MVP

- Live on a production URL.
- A new user can sign up, deposit SOL or USDC, buy and sell a token in one tap, and see accurate
  PnL.
- Every fee charged matches the quoted fee and lands in the fee wallet — verified by
  reconciliation, not by eyeballing.
- A user can search tokens, watch them, view a public profile and follow a trader.
- Privacy setting works and a private profile is genuinely hidden.
- No open critical bugs. Sentry is live and quiet.

---

## 18. Known risks the agent should respect

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Helius free tier sends 1 tx/second | Two users buying at once = a failed trade | Upgrade to Developer ($49/mo) before any real-money testing |
| Fee mismatch between quote and charge | Destroys trust instantly and is a legal problem | Pure versioned fee engine, 100% test coverage, reconciliation job |
| Honeypot tokens | Users lose funds and blame us | Mandatory sell simulation, hard block, risk badge |
| Unsimulated transactions | Silent fund loss | Simulation is not optional, no bypass flag |
| Scope creep into multi-chain or perps | Misses the 11 Nov date | Chain-ready schema, single-chain implementation |
| PnL computed from price APIs | Wrong numbers, inconsistent across screens | Cost basis comes from our own fills only |

---

## 19. Open decisions (confirm before Phase 1 proper, not needed for the MVP)

1. Wallet provider: Privy vs Turnkey vs Dynamic — Privy proposed.
2. Market-data vendor at scale: Birdeye vs Codex vs Mobula — free APIs cover the MVP.
3. Perps provider: Hyperliquid vs Bulk vs Pacifica — Hyperliquid front-runner.
4. Smart-wallet definition thresholds — must be backtested before shipping Phase 2.
5. Whether the fee router is a Jupiter platform-fee integration only, or our own audited
   contract once we add EVM chains. **An audit is required before any EVM launch.**
