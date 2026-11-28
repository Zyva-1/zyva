-- Price alerts (PRD 10.2): price above/below, % move within a window, market cap above/below. One-shot: fires once, then done.
CREATE TABLE price_alerts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  token_id    UUID NOT NULL REFERENCES tokens(id),
  kind        TEXT NOT NULL CHECK (kind IN ('price_above','price_below','pct_move','mcap_above','mcap_below')),
  target      NUMERIC(38,18) NOT NULL CHECK (target > 0),   -- USD price, USD market cap, or percent
  window_min  INT CHECK (window_min IN (5,60,1440)),         -- pct_move only
  base_price  NUMERIC(38,18),                                 -- pct_move: price at the start of the current window
  base_at     TIMESTAMPTZ,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','triggered','cancelled','expired')),
  triggered_at TIMESTAMPTZ,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX price_alerts_active_idx ON price_alerts (status) WHERE status = 'active';
CREATE INDEX price_alerts_user_idx ON price_alerts (user_id, created_at DESC);
