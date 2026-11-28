-- Zyva MVP schema. Amounts: NUMERIC(78,0) base units + decimals. USD: NUMERIC(24,8). Timestamps UTC.
-- chain_id is present from day one so adding chains is additive.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  privy_did     TEXT UNIQUE NOT NULL,
  handle        TEXT UNIQUE,
  email         TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  privacy_mode  TEXT NOT NULL DEFAULT 'public' CHECK (privacy_mode IN ('public','followers','private')),
  privacy_set   BOOLEAN NOT NULL DEFAULT FALSE,   -- false until the onboarding prompt is answered
  trade_delay_s INT NOT NULL DEFAULT 0,
  bio           TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chains (
  id              TEXT PRIMARY KEY,            -- 'solana'
  family          TEXT NOT NULL,               -- svm | evm | ...
  name            TEXT NOT NULL,
  enabled_spot    BOOLEAN NOT NULL DEFAULT FALSE,
  enabled_deposit BOOLEAN NOT NULL DEFAULT FALSE,
  confirmations   TEXT NOT NULL DEFAULT 'finalized',
  rpc_config      JSONB NOT NULL DEFAULT '{}'
);
INSERT INTO chains (id, family, name, enabled_spot, enabled_deposit) VALUES ('solana','svm','Solana',TRUE,TRUE);

CREATE TABLE wallets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chain_id          TEXT NOT NULL REFERENCES chains(id) DEFAULT 'solana',
  address           TEXT NOT NULL,
  privy_wallet_id   TEXT,
  type              TEXT NOT NULL DEFAULT 'embedded' CHECK (type IN ('embedded','external')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chain_id, address)
);
CREATE UNIQUE INDEX wallets_one_embedded_per_user_chain ON wallets (user_id, chain_id) WHERE type = 'embedded';

CREATE TABLE tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id    TEXT NOT NULL REFERENCES chains(id) DEFAULT 'solana',
  address     TEXT NOT NULL,                  -- mint
  symbol      TEXT NOT NULL,
  name        TEXT NOT NULL,
  decimals    INT NOT NULL,
  logo_url    TEXT,
  risk_level  TEXT NOT NULL DEFAULT 'unknown' CHECK (risk_level IN ('unknown','low','medium','high','blocked')),
  risk_detail JSONB NOT NULL DEFAULT '{}',
  risk_checked_at TIMESTAMPTZ,
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  blocked     BOOLEAN NOT NULL DEFAULT FALSE, -- per-token kill switch / honeypot hard block
  UNIQUE (chain_id, address)
);

CREATE TABLE fee_schedules (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version        INT UNIQUE NOT NULL,
  tiers          JSONB NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL
);
INSERT INTO fee_schedules (version, tiers, effective_from) VALUES (
  1,
  '[{"tier":"T1","minUsd":"5.00","maxUsd":"50.00","rateBps":50},
    {"tier":"T2","minUsd":"50.00","maxUsd":"250.00","rateBps":40},
    {"tier":"T3","minUsd":"250.00","maxUsd":"1000.00","rateBps":30},
    {"tier":"T4","minUsd":"1000.00","maxUsd":"5000.00","rateBps":25},
    {"tier":"T5","minUsd":"5000.00","maxUsd":null,"rateBps":20}]',
  '2026-11-01T00:00:00Z'
);

CREATE TABLE quotes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id),
  chain_id      TEXT NOT NULL DEFAULT 'solana',
  side          TEXT NOT NULL CHECK (side IN ('buy','sell')),
  token_in      TEXT NOT NULL,
  token_out     TEXT NOT NULL,
  amount_in     NUMERIC(78,0) NOT NULL,        -- user's total spend (base units)
  est_out       NUMERIC(78,0) NOT NULL,        -- estimated amount user receives AFTER fee
  slippage_bps  INT NOT NULL,
  route         JSONB NOT NULL,                -- Jupiter quote response
  disclosure    JSONB NOT NULL,                -- the four fee lines
  fee_bps       INT NOT NULL,
  fee_tier      TEXT NOT NULL,
  fee_schedule_version INT NOT NULL,
  fee_amount    NUMERIC(78,0) NOT NULL,
  fee_asset     TEXT NOT NULL,
  fee_usd       NUMERIC(24,8) NOT NULL,
  notional_usd  NUMERIC(24,8) NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX quotes_user_idx ON quotes (user_id, created_at DESC);

CREATE TABLE orders (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id),
  wallet_id     UUID NOT NULL REFERENCES wallets(id),
  quote_id      UUID NOT NULL REFERENCES quotes(id),
  chain_id      TEXT NOT NULL DEFAULT 'solana',
  side          TEXT NOT NULL CHECK (side IN ('buy','sell')),
  status        TEXT NOT NULL CHECK (status IN ('quoted','submitted','confirmed','finalized','rejected','failed','expired')),
  slippage_bps  INT NOT NULL,
  tx_hash       TEXT,
  error_code    TEXT,
  error_detail  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (quote_id)                              -- a quote can only ever be executed once
);
CREATE INDEX orders_user_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_open_idx ON orders (status) WHERE status IN ('submitted','confirmed');

CREATE TABLE order_transitions (
  id         BIGSERIAL PRIMARY KEY,
  order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status  TEXT NOT NULL,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  note       TEXT
);

CREATE TABLE fills (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID NOT NULL UNIQUE REFERENCES orders(id),
  user_id      UUID NOT NULL REFERENCES users(id),
  token_id     UUID NOT NULL REFERENCES tokens(id),
  side         TEXT NOT NULL,
  amount_in    NUMERIC(78,0) NOT NULL,
  amount_out   NUMERIC(78,0) NOT NULL,
  token_qty    NUMERIC(78,0) NOT NULL,         -- base units of the traded token
  price_usd    NUMERIC(24,8) NOT NULL,         -- execution price per whole token
  gross_usd    NUMERIC(24,8) NOT NULL,
  fee_amount   NUMERIC(78,0) NOT NULL,
  fee_asset    TEXT NOT NULL,
  fee_usd      NUMERIC(24,8) NOT NULL,
  fee_tier     TEXT NOT NULL,
  fee_rate_bps INT NOT NULL,
  fee_schedule_version INT NOT NULL,
  gas_paid     NUMERIC(78,0) NOT NULL DEFAULT 0, -- lamports
  gas_usd      NUMERIC(24,8) NOT NULL DEFAULT 0,
  block_time   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fills_user_idx ON fills (user_id, block_time DESC);

-- Shadow ledger: append only (enforced by trigger below)
CREATE TABLE ledger_entries (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id),
  wallet_id  UUID REFERENCES wallets(id),
  type       TEXT NOT NULL CHECK (type IN ('deposit','withdrawal','trade','fee')),
  asset      TEXT NOT NULL,
  amount     NUMERIC(78,0) NOT NULL,           -- signed base units (+in / -out)
  tx_hash    TEXT,
  ref_id     UUID,                             -- order / withdrawal id
  status     TEXT NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ledger_user_idx ON ledger_entries (user_id, created_at DESC);
CREATE INDEX ledger_tx_idx ON ledger_entries (tx_hash);

CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION '% on % is not allowed (append-only)', TG_OP, TG_TABLE_NAME; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER fills_immutable BEFORE UPDATE OR DELETE ON fills
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TABLE positions (
  user_id          UUID NOT NULL REFERENCES users(id),
  token_id         UUID NOT NULL REFERENCES tokens(id),
  qty              NUMERIC(78,0) NOT NULL DEFAULT 0,
  cost_basis_usd   NUMERIC(24,8) NOT NULL DEFAULT 0,
  avg_cost_usd     NUMERIC(24,8) NOT NULL DEFAULT 0,
  realized_pnl_usd NUMERIC(24,8) NOT NULL DEFAULT 0,
  state            JSONB NOT NULL,             -- full PnL engine state (peak, cycles, closed list)
  has_external_basis BOOLEAN NOT NULL DEFAULT FALSE,
  opened_at        TIMESTAMPTZ,
  closed_at        TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, token_id)
);

CREATE TABLE follows (
  follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id);

CREATE TABLE watchlist_items (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_id   UUID NOT NULL REFERENCES tokens(id),
  sort_order INT NOT NULL DEFAULT 0,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, token_id)
);

CREATE TABLE feed_items (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- the trader who acted
  kind       TEXT NOT NULL CHECK (kind IN ('buy','sell','new_position','closed_position')),
  token_id   UUID NOT NULL REFERENCES tokens(id),
  usd_value  NUMERIC(24,8) NOT NULL,
  pnl_usd    NUMERIC(24,8),
  fill_id    UUID REFERENCES fills(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX feed_user_idx ON feed_items (user_id, id DESC);

CREATE TABLE idempotency_keys (
  user_id    UUID NOT NULL,
  key        TEXT NOT NULL,
  route      TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response   JSONB,
  status     INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key, route)
);

CREATE TABLE deposits (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  wallet_id   UUID NOT NULL REFERENCES wallets(id),
  tx_hash     TEXT NOT NULL,
  asset       TEXT NOT NULL,                   -- SOL | USDC | USDT | mint for unsupported
  supported   BOOLEAN NOT NULL DEFAULT TRUE,
  amount      NUMERIC(78,0) NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tx_hash, wallet_id, asset)
);

CREATE TABLE withdrawals (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  wallet_id   UUID NOT NULL REFERENCES wallets(id),
  to_address  TEXT NOT NULL,
  asset       TEXT NOT NULL,
  amount      NUMERIC(78,0) NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('held','pending','submitted','confirmed','failed','cancelled')),
  release_at  TIMESTAMPTZ,                     -- 24h hold for first send to a new address
  tx_hash     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX withdrawals_user_idx ON withdrawals (user_id, created_at DESC);

CREATE TABLE known_withdrawal_addresses (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address    TEXT NOT NULL,
  first_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, address)
);

CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE kill_switches (
  key        TEXT PRIMARY KEY,                 -- 'global' | 'trading' | 'withdrawals' | 'token:<mint>'
  enabled    BOOLEAN NOT NULL DEFAULT FALSE,   -- true = switch is ON (feature disabled)
  reason     TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  payload    JSONB NOT NULL DEFAULT '{}',
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notif_user_idx ON notifications (user_id, id DESC);
