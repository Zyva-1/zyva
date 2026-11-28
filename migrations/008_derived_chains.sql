-- Litecoin, Dogecoin and Cardano: addresses worked out from keys Privy already holds. Receive-only for now.
INSERT INTO chains (id, family, name, enabled_spot, enabled_deposit) VALUES
  ('litecoin', 'bitcoin', 'Litecoin', FALSE, FALSE),
  ('dogecoin', 'bitcoin', 'Dogecoin', FALSE, FALSE),
  ('cardano',  'cardano', 'Cardano',  FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;
