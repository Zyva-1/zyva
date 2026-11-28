-- Chains a user can now receive on with their own embedded wallet (Privy). Trading stays Solana-only (enabled_spot = FALSE).
INSERT INTO chains (id, family, name, enabled_spot, enabled_deposit) VALUES
  ('bitcoin', 'bitcoin', 'Bitcoin',    FALSE, FALSE),
  ('tron',    'tron',    'Tron',       FALSE, FALSE),
  ('ton',     'ton',     'TON',        FALSE, FALSE),
  ('sui',     'sui',     'Sui',        FALSE, FALSE),
  ('aptos',   'aptos',   'Aptos',      FALSE, FALSE),
  ('xrp',     'xrpl',    'XRP Ledger', FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;
