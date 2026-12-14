CREATE SCHEMA IF NOT EXISTS studio_orders;
CREATE TABLE IF NOT EXISTS studio_orders.notice (
 mode text NOT NULL CHECK (mode IN ('sandbox','live')),
 session_id text NOT NULL,
 package text NOT NULL CHECK (package IN ('Start','Premium')),
 state text NOT NULL CHECK (state IN ('sending','accepted')),
 provider_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(mode,session_id)
);

CREATE TABLE IF NOT EXISTS studio_orders.buyer_notice (
 mode text NOT NULL CHECK (mode IN ('sandbox','live')),
 session_id text NOT NULL,
 package text NOT NULL CHECK (package IN ('Start','Premium')),
 state text NOT NULL CHECK (state IN ('sending','accepted')),
 provider_id text,
 code_hash text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(mode,session_id)
);
