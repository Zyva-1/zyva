-- Buying and selling coins on Base, Ethereum and BNB Chain (routed by LI.FI). Off until an admin switches a chain on (chains.enabled_spot).
ALTER TABLE swaps ADD COLUMN IF NOT EXISTS from_token TEXT;
ALTER TABLE swaps ADD COLUMN IF NOT EXISTS to_token   TEXT;
CREATE INDEX IF NOT EXISTS swaps_user_to_token_idx ON swaps (user_id, to_chain, to_token) WHERE to_token IS NOT NULL;
