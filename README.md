# BuildLens: CI failure triage

BuildLens groups CI job failures by root signature, so engineers see "this TS2322 in `run_a.ts` broke 10 builds
across 4 repos" instead of scrolling raw logs. CI events stream through Kafka into PostgreSQL. A React/TypeScript UI
serves search and per-repo failure rates, and OpenTelemetry sends traces, metrics and logs to Grafana.

![Triage UI](docs/triage-ui.jpg)

## Architecture

```
CI webhook / scripts/generate.ts
        │  POST /api/events (zod-validated)
        ▼
  API (Express, TypeScript) ──produce──▶ Kafka topic ci-events (Redpanda, 3 partitions, keyed by repo)
        ▲                                         │ consume (group buildlens-worker)
        │ GET /api/groups, /api/groups/:sig,      ▼
        │     /api/stats                    Worker: extract failing lines → normalize → signature
        │                                         │ one transaction per event, idempotent on event_id
  React UI (Vite) ◀──────────── PostgreSQL ◀──────┘ builds · failure_groups · failures
        
  API + worker ──OTLP──▶ grafana/otel-lgtm (OTel Collector → Tempo traces, Prometheus metrics, Loki logs)
```

- **Grouping:** `server/src/signature.ts` strips what varies between runs (timestamps, UUIDs, hashes, line
  numbers, directories, numbers) and hashes the rest. Same error, same file → one group; different file → separate.
- **Delivery:** Kafka is at-least-once. `builds.event_id` is `UNIQUE` and the insert is `ON CONFLICT DO NOTHING`, so
  a redelivered event changes nothing (covered by an integration test).
- **Data model:** `server/migrations/`, with CHECK constraints on status, duration and commit SHA, and FKs with cascade.

## Run it

```sh
docker compose up -d --wait            # postgres :5432, kafka :19092, grafana :3001 (admin/admin)
cd server && npm i && npm run migrate
npm run api                            # :4000
npm run worker                         # second terminal
cd ../web && npm i && npm run dev      # :5173
cd ../server && npx tsx scripts/generate.ts 300   # simulated CI events
sh ../grafana/load-dashboard.sh        # Grafana dashboard "BuildLens"
```

Tests: `cd server && npm test` (Vitest: signature unit tests, API contract tests, PostgreSQL integration tests
that run when the compose database is up). Types: `npm run typecheck`, `cd web && npx tsc -b`.

## Performance investigation

Measured with `scripts/bench.ts` (8 concurrent clients) against synthetic load volume from `scripts/seed-load.sql`:
400k builds, 200k failure rows, 3,000 signatures. Raw results are in `docs/bench/`.

1. **Errors under load.** At that volume, 189 of 200 `GET /api/groups` requests returned 500. The logs (with trace
   IDs) showed `could not resize shared memory segment ... No space left on device`: Docker's 64 MB `/dev/shm`
   ran out under concurrent parallel queries. Fix: `shm_size: 256mb` → 0 errors.
2. **Slow list query.** With errors gone, `/api/groups` still had **p95 1,464 ms**. The query joined and aggregated
   every failure row, and every read path was a sequential scan. Fix: `002_indexes.sql` (composite
   `(signature, created_at DESC)`, FK, recency and time-window indexes), plus a rewritten list query that picks the
   newest 50 groups from an index first and counts repos only for those (LATERAL).

| Endpoint (p95, ms) | Baseline | After | 
|---|---|---|
| `GET /api/groups` | 1,463.8 | 57.2 (repeat runs: 56.9, 51.4) |
| `GET /api/groups/:sig` | 80.0 | 38.2 |
| `GET /api/stats` | 98.8 | 48.9 |
| `GET /api/groups?repo=…` | 214.2 | 129.8 |

Still open: the `/api/groups` p99 tail (~800 ms on 1% of requests). Next step is the slowest-traces table on the
Grafana dashboard.

![Grafana dashboard](docs/grafana-dashboard.jpg)

## How AI was used

Built with Claude Code as the coding assistant. Every AI-written change went through a feature branch, ran the test
suite and type checks, and was exercised end to end before merging. That validation caught real defects in the
generated code, each fixed with a test:
- Relative vs absolute paths to the same file produced different signatures (unit test caught it).
- `npm ERR!` and bare `FAIL tests/...` lines were never extracted, which hid the whole dependency category
  (spotted by checking the end-to-end output against the generator's 8 templates).
- Shared-memory exhaustion and the sequential-scan list query (found by the load benchmark, above).
- kafkajs hanging on Windows because the broker advertised `localhost` (IPv6 `::1`). It now advertises 127.0.0.1.
