-- EVM networks a user's Ethereum-style wallet can receive on. Trading stays Solana-only for now (enabled_spot = FALSE).
-- enabled_deposit stays FALSE until balance/deposit reading for that network is switched on.
INSERT INTO chains (id, family, name, enabled_spot, enabled_deposit) VALUES
  ('ethereum',  'evm', 'Ethereum',          FALSE, FALSE),
  ('base',      'evm', 'Base',              FALSE, FALSE),
  ('arbitrum',  'evm', 'Arbitrum One',      FALSE, FALSE),
  ('optimism',  'evm', 'Optimism',          FALSE, FALSE),
  ('polygon',   'evm', 'Polygon',           FALSE, FALSE),
  ('bsc',       'evm', 'BNB Smart Chain',   FALSE, FALSE),
  ('avalanche', 'evm', 'Avalanche C-Chain', FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;
