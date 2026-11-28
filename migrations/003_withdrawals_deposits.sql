ALTER TABLE withdrawals ADD COLUMN usd_value NUMERIC(24,8) NOT NULL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN message_b64 TEXT;
ALTER TABLE withdrawals ADD COLUMN blockhash TEXT;
ALTER TABLE withdrawals ADD COLUMN last_valid_block_height BIGINT;
CREATE INDEX deposits_user_idx ON deposits (user_id, created_at DESC);
CREATE INDEX deposits_pending_idx ON deposits (status) WHERE status = 'pending';
CREATE TABLE wallet_scan_cursors (
  wallet_id UUID PRIMARY KEY REFERENCES wallets(id) ON DELETE CASCADE,
  last_signature TEXT,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
