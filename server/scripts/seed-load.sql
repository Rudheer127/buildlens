-- Synthetic load-test volume (repos named load/*): 400k builds, ~200k failure rows over 3,000
-- signatures with a skewed (few hot, many rare) distribution. Used only for latency benchmarks.
INSERT INTO failure_groups (signature, category, sample, first_seen, last_seen, occurrences)
SELECT lpad(to_hex(g), 16, '0'), (ARRAY['compile','test','infra','resource','dependency','lint'])[1 + g % 6],
       'load-test failure signature ' || g, now(), now(), 0
  FROM generate_series(1, 3000) g
ON CONFLICT DO NOTHING;

INSERT INTO builds (event_id, repo, branch, commit_sha, job, status, duration_ms, started_at)
SELECT gen_random_uuid(), 'load/repo-' || (i % 20), 'main', md5(i::text), 'build',
       CASE WHEN i % 2 = 0 THEN 'failure' ELSE 'success' END,
       (random() * 600000)::int, now() - random() * interval '30 days'
  FROM generate_series(1, 400000) i;

INSERT INTO failures (build_id, signature, line, created_at)
SELECT b.id, lpad(to_hex(1 + floor(power(random(), 2) * 2999)::int), 16, '0'), 'load-test failure', b.started_at
  FROM builds b WHERE b.status = 'failure' AND b.repo LIKE 'load/%';

UPDATE failure_groups g SET occurrences = c.n, first_seen = c.mn, last_seen = c.mx
  FROM (SELECT signature, count(*) n, min(created_at) mn, max(created_at) mx FROM failures GROUP BY 1) c
 WHERE c.signature = g.signature;
ANALYZE;
