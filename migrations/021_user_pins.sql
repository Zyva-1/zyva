-- Transaction PIN: a 4-digit code asked before money leaves the account. Only a salted, peppered hash is stored (never the PIN itself).
CREATE TABLE user_pins (
  user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hash         TEXT NOT NULL,
  salt         TEXT NOT NULL,
  failed       INT  NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  set_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
