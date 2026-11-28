-- Swaps and cross-chain swaps made through Zyva on non-Solana networks (routed by LI.FI).
CREATE TABLE IF NOT EXISTS swaps (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id),
  from_chain    TEXT NOT NULL,
  to_chain      TEXT NOT NULL,
  from_symbol   TEXT NOT NULL,
  to_symbol     TEXT NOT NULL,
  from_amount   NUMERIC(78,0) NOT NULL,
  to_amount_min NUMERIC(78,0) NOT NULL,
  to_amount_est NUMERIC(78,0) NOT NULL,
  usd_value     NUMERIC(24,8) NOT NULL DEFAULT 0,
  fee_usd       NUMERIC(24,8) NOT NULL DEFAULT 0,
  tx_hash       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','confirmed','failed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS swaps_user_idx ON swaps (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS swaps_open_idx ON swaps (status) WHERE status = 'submitted';
CREATE UNIQUE INDEX IF NOT EXISTS swaps_tx_idx ON swaps (from_chain, tx_hash);
