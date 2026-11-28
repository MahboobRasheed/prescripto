-- Prescripto PostgreSQL schema (idempotent: safe to run on every start)

CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL,
  email       TEXT        NOT NULL,
  password    TEXT        NOT NULL,
  image       TEXT        NOT NULL DEFAULT '',
  address     JSONB       NOT NULL DEFAULT '{"line1":"","line2":""}'::jsonb,
  gender      TEXT        NOT NULL DEFAULT 'Not Selected',
  dob         TEXT        NOT NULL DEFAULT 'Not Selected',
  phone       TEXT        NOT NULL DEFAULT '0000000000',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

CREATE TABLE IF NOT EXISTS doctors (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT          NOT NULL,
  email         TEXT          NOT NULL,
  password      TEXT          NOT NULL,
  image         TEXT          NOT NULL,
  speciality    TEXT          NOT NULL,
  degree        TEXT          NOT NULL,
  experience    TEXT          NOT NULL,
  about         TEXT          NOT NULL,
  fees          NUMERIC(10,2) NOT NULL CHECK (fees >= 0),
  address       JSONB         NOT NULL DEFAULT '{"line1":"","line2":""}'::jsonb,
  available     BOOLEAN       NOT NULL DEFAULT TRUE,
  rating        NUMERIC(2,1)  NOT NULL DEFAULT 0,
  review_count  INTEGER       NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS doctors_email_key ON doctors (lower(email));
CREATE INDEX IF NOT EXISTS doctors_speciality_idx ON doctors (speciality);

CREATE TABLE IF NOT EXISTS appointments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- kept (as NULL) if a doctor is deleted, so visit history survives
  doc_id        UUID          REFERENCES doctors(id) ON DELETE SET NULL,
  slot_date     TEXT          NOT NULL,          -- YYYY-MM-DD
  slot_time     TEXT          NOT NULL,          -- HH:MM
  user_data     JSONB         NOT NULL,          -- patient snapshot at booking time
  doc_data      JSONB         NOT NULL,          -- doctor snapshot at booking time
  amount        NUMERIC(10,2) NOT NULL,
  booked_at     BIGINT        NOT NULL,          -- epoch milliseconds
  cancelled     BOOLEAN       NOT NULL DEFAULT FALSE,
  payment       BOOLEAN       NOT NULL DEFAULT FALSE,
  is_completed  BOOLEAN       NOT NULL DEFAULT FALSE,
  reason        TEXT          NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  prescription  JSONB         NOT NULL DEFAULT '{"diagnosis":"","medicines":[],"notes":"","followUpDate":"","issuedAt":null}'::jsonb
);

-- The database itself guarantees a doctor slot can never be booked twice.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_slot_key
  ON appointments (doc_id, slot_date, slot_time)
  WHERE cancelled = FALSE AND doc_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS appointments_user_idx ON appointments (user_id, booked_at DESC);
CREATE INDEX IF NOT EXISTS appointments_doc_idx  ON appointments (doc_id, booked_at DESC);
CREATE INDEX IF NOT EXISTS appointments_recent_idx ON appointments (booked_at DESC);

CREATE TABLE IF NOT EXISTS reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id   UUID        NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name   TEXT        NOT NULL,
  rating      SMALLINT    NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT        NOT NULL DEFAULT '' CHECK (char_length(comment) <= 600),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doctor_id, user_id)
);
CREATE INDEX IF NOT EXISTS reviews_doctor_idx ON reviews (doctor_id, created_at DESC);
