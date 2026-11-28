-- Swaps routed by THORChain: created as 'pending' (waiting for the user's signature), then submitted.
ALTER TABLE swaps ADD COLUMN IF NOT EXISTS engine TEXT NOT NULL DEFAULT 'lifi';
ALTER TABLE swaps ADD COLUMN IF NOT EXISTS plan JSONB;
ALTER TABLE swaps ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE swaps ALTER COLUMN tx_hash DROP NOT NULL;
ALTER TABLE swaps DROP CONSTRAINT IF EXISTS swaps_status_check;
ALTER TABLE swaps ADD CONSTRAINT swaps_status_check CHECK (status IN ('pending','submitted','confirmed','failed'));
