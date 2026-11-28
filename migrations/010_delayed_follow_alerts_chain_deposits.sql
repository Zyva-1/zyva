-- 1) Alerts for followers of traders who use a trade delay: the notification exists but only becomes visible/delivered after the delay.
ALTER TABLE notifications ADD COLUMN deliver_at TIMESTAMPTZ;
CREATE INDEX notif_due_idx ON notifications (deliver_at) WHERE deliver_at IS NOT NULL;

-- 2) Deposits seen on chains other than Solana (detected by balance change), so they show in history and the admin timeline.
CREATE TABLE chain_deposits (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  wallet_id   UUID NOT NULL REFERENCES wallets(id),
  chain_id    TEXT NOT NULL,
  asset       TEXT NOT NULL,
  amount      NUMERIC(40,12) NOT NULL,
  usd_value   NUMERIC(24,8),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX chain_deposits_user_idx ON chain_deposits (user_id, detected_at DESC);
