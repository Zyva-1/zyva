-- Withdrawals on every chain, not only Solana. Existing rows are Solana.
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS chain_id   TEXT NOT NULL DEFAULT 'solana';
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS contract   TEXT;                -- token contract (null = the chain's own coin)
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS decimals   INT;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS tx_request JSONB;               -- what the client must sign (EVM transaction / chain payload)
CREATE INDEX IF NOT EXISTS withdrawals_chain_submitted_idx ON withdrawals (chain_id) WHERE status = 'submitted';
