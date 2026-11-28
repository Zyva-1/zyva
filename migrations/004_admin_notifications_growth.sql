-- Admin roles, audit log, announcements, notification delivery + prefs, referrals.

ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','support','admin'));
ALTER TABLE users ADD COLUMN suspended_reason TEXT;
ALTER TABLE users ADD COLUMN referral_code TEXT UNIQUE;
ALTER TABLE users ADD COLUMN referred_by UUID REFERENCES users(id);
CREATE INDEX users_referred_by_idx ON users (referred_by) WHERE referred_by IS NOT NULL;
CREATE INDEX users_created_idx ON users (created_at DESC);

UPDATE users SET referral_code = substr(md5(id::text || random()::text), 1, 8) WHERE referral_code IS NULL;

CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    UUID REFERENCES users(id),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  detail      JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_created_idx ON audit_log (id DESC);
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TABLE announcements (
  id         BIGSERIAL PRIMARY KEY,
  message    TEXT NOT NULL,
  level      TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info','warning','critical')),
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Notification delivery (push / email) and per-user preferences
ALTER TABLE notifications ADD COLUMN delivered_at TIMESTAMPTZ;
CREATE INDEX notif_undelivered_idx ON notifications (id) WHERE delivered_at IS NULL;

CREATE TABLE notification_prefs (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  trade_fills    BOOLEAN NOT NULL DEFAULT TRUE,
  money_moves    BOOLEAN NOT NULL DEFAULT TRUE,   -- deposits / withdrawals
  new_followers  BOOLEAN NOT NULL DEFAULT TRUE,
  followed_trades BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
  email_enabled  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE push_subscriptions (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX push_user_idx ON push_subscriptions (user_id);

-- Leaderboard support: closed-trade results per user (win/loss), derived from feed_items already; index for windows.
CREATE INDEX feed_pnl_idx ON feed_items (created_at DESC) WHERE pnl_usd IS NOT NULL;
