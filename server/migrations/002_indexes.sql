-- Found with scripts/bench.ts + traces at 200k failure rows: every read path was a sequential scan.
-- Group detail: newest occurrences of one signature.
CREATE INDEX IF NOT EXISTS failures_signature_created_at_idx ON failures (signature, created_at DESC) INCLUDE (build_id);
-- FK lookups and ON DELETE CASCADE from builds.
CREATE INDEX IF NOT EXISTS failures_build_id_idx ON failures (build_id);
-- Group list ordered by recency.
CREATE INDEX IF NOT EXISTS failure_groups_last_seen_idx ON failure_groups (last_seen DESC);
-- 24h failure-rate window.
CREATE INDEX IF NOT EXISTS builds_started_at_idx ON builds (started_at);
