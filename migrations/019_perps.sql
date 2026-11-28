-- Perpetual futures through Hyperliquid. The user's own Zyva EVM wallet is the Hyperliquid account ("master").
-- Zyva holds only a TRADING key (an "agent") that Hyperliquid lets place and cancel orders but never withdraw. It is stored encrypted.
CREATE TABLE perp_accounts (
  user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  address         TEXT NOT NULL,               -- the user's EVM wallet = their Hyperliquid account
  agent_address   TEXT NOT NULL,
  agent_key_enc   TEXT NOT NULL,               -- AES-256-GCM, key from PERPS_KEY_SECRET
  agent_approved  BOOLEAN NOT NULL DEFAULT FALSE,
  enable_nonce    BIGINT,                      -- nonce of the approval we asked the user to sign
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE perp_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('open','close','leverage','withdraw','enable','cancel')),
  coin         TEXT,
  is_buy       BOOLEAN,
  size         NUMERIC(38,10),
  px           NUMERIC(38,10),
  notional_usd NUMERIC(24,8),
  status       TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','failed','pending')),
  detail       JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX perp_events_user_idx ON perp_events (user_id, created_at DESC);
-- one warning per position per level, until the position is gone
CREATE TABLE perp_risk_alerts (
  user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coin     TEXT NOT NULL,
  level    INT NOT NULL,
  sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, coin, level)
);
