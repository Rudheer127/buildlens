// Kafka consumer: turns each CI event into a build row plus grouped failure rows, in one transaction.
import { metrics } from "@opentelemetry/api";
import type { Pool, PoolClient } from "pg";
import { config } from "./config";
import { pool } from "./db";
import { CiEvent } from "./events";
import { kafka } from "./kafka";
import { log } from "./log";
import { categorize, extractFailureLines, signature } from "./signature";

const meter = metrics.getMeter("buildlens-worker");
const processed = meter.createCounter("buildlens_events_processed", { description: "CI events consumed, by outcome" });
const failureLines = meter.createCounter("buildlens_failure_lines", { description: "Failure lines grouped, by category" });

export async function processEvent(db: Pool, ev: CiEvent): Promise<"inserted" | "duplicate"> {
  const client: PoolClient = await db.connect();
  try {
    await client.query("BEGIN");
    const ins = await client.query(
      `INSERT INTO builds (event_id, repo, branch, commit_sha, job, status, duration_ms, started_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (event_id) DO NOTHING RETURNING id`,
      [ev.eventId, ev.repo, ev.branch, ev.commit, ev.job, ev.status, ev.durationMs, ev.startedAt],
    );
    if (ins.rowCount === 0) {
      await client.query("ROLLBACK");
      return "duplicate"; // at-least-once delivery: a redelivered event changes nothing
    }
    const buildId = ins.rows[0].id;
    const lines = ev.status === "failure" ? extractFailureLines(ev.log) : [];
    for (const line of lines) {
      const sig = signature(line);
      const category = categorize(line);
      await client.query(
        `INSERT INTO failure_groups (signature, category, sample, first_seen, last_seen, occurrences)
         VALUES ($1,$2,$3,$4,$4,1)
         ON CONFLICT (signature) DO UPDATE SET occurrences = failure_groups.occurrences + 1,
           last_seen = GREATEST(failure_groups.last_seen, EXCLUDED.last_seen),
           first_seen = LEAST(failure_groups.first_seen, EXCLUDED.first_seen)`,
        [sig, category, line, ev.startedAt],
      );
      await client.query("INSERT INTO failures (build_id, signature, line, created_at) VALUES ($1,$2,$3,$4)", [
        buildId, sig, line, ev.startedAt,
      ]);
      failureLines.add(1, { category });
    }
    await client.query("COMMIT");
    return "inserted";
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function main() {
  const consumer = kafka.consumer({ groupId: "buildlens-worker" });
  await consumer.connect();
  await consumer.subscribe({ topic: config.topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      const parsed = CiEvent.safeParse(JSON.parse(message.value?.toString() ?? "null"));
      if (!parsed.success) {
        processed.add(1, { outcome: "invalid" });
        log.warn({ issues: parsed.error.issues }, "dropping invalid event");
        return;
      }
      const outcome = await processEvent(pool, parsed.data); // throws -> kafkajs retries the message
      processed.add(1, { outcome });
      log.info({ eventId: parsed.data.eventId, repo: parsed.data.repo, outcome }, "event processed");
    },
  });
  const stop = async () => {
    await consumer.disconnect();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  log.info({ topic: config.topic }, "worker started");
}

if (require.main === module) main();
