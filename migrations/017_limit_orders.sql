-- Limit buy / limit sell / take profit / stop loss. A row waits until the token's price reaches trigger_price_usd,
-- then the worker places a normal trade for the user through the same quote -> execute path as a market order.
CREATE TABLE limit_orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id),
  token_id          UUID NOT NULL REFERENCES tokens(id),
  kind              TEXT NOT NULL CHECK (kind IN ('limit_buy','limit_sell','take_profit','stop_loss')),
  trigger_price_usd NUMERIC(38,18) NOT NULL CHECK (trigger_price_usd > 0),
  amount_usd        NUMERIC(24,8),                       -- buys: how much to spend
  percent           INT CHECK (percent BETWEEN 1 AND 100), -- sells: share of the position at trigger time
  quote_asset       TEXT NOT NULL DEFAULT 'SOL' CHECK (quote_asset IN ('SOL','USDC')),
  slippage_bps      INT NOT NULL DEFAULT 100,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','triggered','submitted','filled','failed','cancelled','expired')),
  group_id          UUID,                                -- take profit + stop loss placed together: when one triggers the other is cancelled
  expires_at        TIMESTAMPTZ NOT NULL,
  triggered_at      TIMESTAMPTZ,
  order_id          UUID REFERENCES orders(id),
  attempts          INT NOT NULL DEFAULT 0,
  retry_after       TIMESTAMPTZ,
  error             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX limit_orders_active_idx ON limit_orders (status) WHERE status IN ('active','triggered','submitted');
CREATE INDEX limit_orders_user_idx ON limit_orders (user_id, created_at DESC);
