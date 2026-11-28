-- Last balance the deposit watcher saw per wallet and coin, for chains other than Solana (Solana is watched by transaction history).
CREATE TABLE balance_snapshots (
  wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  amount NUMERIC(40,12) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet_id, symbol)
);
