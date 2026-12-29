CREATE TABLE IF NOT EXISTS donation_settings (
  key TEXT PRIMARY KEY CHECK (key = 'minimumAmount'),
  value INTEGER NOT NULL CHECK (value >= 50),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO donation_settings (key, value)
VALUES ('minimumAmount', 50)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY CHECK (id IN ('bkash', 'nagad', 'rocket', 'upay', 'card', 'bank')),
  active BOOLEAN NOT NULL DEFAULT FALSE,
  type TEXT NOT NULL CHECK (type IN ('manual', 'gateway')),
  action TEXT NOT NULL CHECK (action IN ('send_money', 'bank_transfer', 'gateway')),
  recipient TEXT,
  instructions JSONB NOT NULL DEFAULT '{"en":[],"bn":[]}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (type = 'manual' AND action IN ('send_money', 'bank_transfer') AND recipient IS NOT NULL AND length(trim(recipient)) > 0)
    OR (type = 'gateway' AND action = 'gateway')
  )
);

CREATE TABLE IF NOT EXISTS donations (
  reference TEXT PRIMARY KEY,
  idempotency_hash CHAR(64) NOT NULL UNIQUE,
  payment_method TEXT NOT NULL REFERENCES payment_methods(id),
  transaction_hash CHAR(64) NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 50),
  private_data BYTEA NOT NULL,
  private_data_iv BYTEA NOT NULL,
  private_data_tag BYTEA NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  UNIQUE (payment_method, transaction_hash)
);

CREATE INDEX IF NOT EXISTS donations_status_created_idx
  ON donations (status, created_at DESC);
