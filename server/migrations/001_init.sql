-- One row per CI job run received from the event stream.
CREATE TABLE IF NOT EXISTS builds (
  id          BIGSERIAL PRIMARY KEY,
  event_id    UUID        NOT NULL UNIQUE,              -- idempotency: replays of the same event are ignored
  repo        TEXT        NOT NULL,
  branch      TEXT        NOT NULL,
  commit_sha  TEXT        NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{7,40}$'),
  job         TEXT        NOT NULL,
  status      TEXT        NOT NULL CHECK (status IN ('success', 'failure')),
  duration_ms INTEGER     NOT NULL CHECK (duration_ms >= 0),
  started_at  TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per distinct failure signature (normalized error line).
CREATE TABLE IF NOT EXISTS failure_groups (
  signature   CHAR(16)    PRIMARY KEY,
  category    TEXT        NOT NULL,
  sample      TEXT        NOT NULL,
  first_seen  TIMESTAMPTZ NOT NULL,
  last_seen   TIMESTAMPTZ NOT NULL,
  occurrences INTEGER     NOT NULL DEFAULT 0 CHECK (occurrences >= 0)
);

-- Each concrete failing line, linked to its build and group.
CREATE TABLE IF NOT EXISTS failures (
  id         BIGSERIAL PRIMARY KEY,
  build_id   BIGINT      NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  signature  CHAR(16)    NOT NULL REFERENCES failure_groups(signature),
  line       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
