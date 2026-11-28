-- Private-key export: step-up request, then a cooling-off hold (email sent), then a one-time claim window.
CREATE TABLE IF NOT EXISTS key_export_requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','used','cancelled')),
  ready_at    TIMESTAMPTZ NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS key_export_one_pending ON key_export_requests(user_id) WHERE status='pending';
