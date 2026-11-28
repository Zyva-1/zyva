-- Referral commissions: a share of the fee Zyva earns on an invited user's trades, paid out by an admin.
CREATE TABLE referral_payouts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id  UUID NOT NULL REFERENCES users(id),
  amount_usd   NUMERIC(24,8) NOT NULL CHECK (amount_usd > 0),
  asset        TEXT NOT NULL DEFAULT 'USDC',
  to_address   TEXT NOT NULL,
  tx_hash      TEXT,
  status       TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','sent','failed')),
  error        TEXT,
  admin_id     UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);
CREATE INDEX referral_payouts_referrer_idx ON referral_payouts (referrer_id, created_at DESC);

CREATE TABLE referral_commissions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fill_id      UUID NOT NULL UNIQUE REFERENCES fills(id),      -- one commission per fill, so re-running accrual never double counts
  referrer_id  UUID NOT NULL REFERENCES users(id),
  referred_id  UUID NOT NULL REFERENCES users(id),
  fee_usd      NUMERIC(24,8) NOT NULL,                          -- the fee Zyva earned on that fill
  rate_bps     INT NOT NULL,                                    -- share given away, in basis points (2000 = 20%)
  amount_usd   NUMERIC(24,8) NOT NULL,
  status       TEXT NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued','processing','paid','void')),
  payout_id    UUID REFERENCES referral_payouts(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX referral_comm_referrer_idx ON referral_commissions (referrer_id, status);
CREATE INDEX referral_comm_referred_idx ON referral_commissions (referred_id);

-- The wallet payouts are sent from. Created once by an admin; its keys stay with Privy, never in Zyva.
CREATE TABLE payout_wallet (
  id               BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  privy_wallet_id  TEXT NOT NULL,
  address          TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
