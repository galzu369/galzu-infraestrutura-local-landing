BEGIN;
CREATE SCHEMA IF NOT EXISTS academy_measurement;
REVOKE ALL ON SCHEMA academy_measurement FROM PUBLIC;

CREATE TABLE IF NOT EXISTS academy_measurement.contexts (
  reference_hash text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  cohort text NOT NULL,
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  source jsonb NOT NULL,
  user_data jsonb NOT NULL,
  consumed_session text UNIQUE
);
CREATE TABLE IF NOT EXISTS academy_measurement.purchases (
  session_id text PRIMARY KEY,
  payment_intent text NOT NULL UNIQUE,
  livemode boolean NOT NULL,
  cohort text NOT NULL,
  schedule text,
  amount_total bigint NOT NULL CHECK (amount_total > 0),
  currency text NOT NULL,
  paid_at bigint NOT NULL,
  source jsonb NOT NULL,
  source_status text NOT NULL,
  refund_amount bigint NOT NULL DEFAULT 0,
  refund_currency text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS academy_measurement.refunds (
  payment_intent text PRIMARY KEY,
  amount bigint NOT NULL CHECK (amount >= 0),
  currency text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS academy_measurement.events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS academy_measurement.outbox (
  session_id text PRIMARY KEY REFERENCES academy_measurement.purchases(session_id),
  event_id text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','sending','sent','rejected','uncertain','cancelled','expired')),
  attempts integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  receipt jsonb
);
CREATE INDEX IF NOT EXISTS outbox_pending ON academy_measurement.outbox(state, updated_at);
CREATE INDEX IF NOT EXISTS contexts_expiry ON academy_measurement.contexts(expires_at);
-- No public tables, HTTP database API, client database keys or anonymous policies.
ALTER TABLE academy_measurement.contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_measurement.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_measurement.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_measurement.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_measurement.outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA academy_measurement FROM PUBLIC;
COMMIT;
