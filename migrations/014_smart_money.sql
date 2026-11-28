-- "Smart money": buys by wallets we trust (curated external wallets + Zyva's own proven traders), grouped into per-token signals.
CREATE TABLE smart_wallets (
  address    TEXT PRIMARY KEY,
  label      TEXT NOT NULL DEFAULT '',
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  added_by   UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE smart_buys (
  id        BIGSERIAL PRIMARY KEY,
  wallet    TEXT NOT NULL,                 -- external address, or 'zyva:<handle>' for an internal trader
  label     TEXT NOT NULL DEFAULT '',
  mint      TEXT NOT NULL,
  symbol    TEXT NOT NULL DEFAULT '',
  usd       NUMERIC(24,8) NOT NULL DEFAULT 0,
  tx_sig    TEXT NOT NULL,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tx_sig, wallet)
);
CREATE INDEX smart_buys_mint_at_idx ON smart_buys (mint, at DESC);
CREATE INDEX smart_buys_at_idx ON smart_buys (at DESC);
-- One alert per user per token per cooldown, so a busy token cannot spam anyone.
CREATE TABLE smart_alerts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mint    TEXT NOT NULL,
  at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mint)
);
ALTER TABLE notification_prefs ADD COLUMN smart_money BOOLEAN NOT NULL DEFAULT TRUE;
