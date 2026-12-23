// HTTP API: accepts CI events (published to Kafka) and serves failure groups to the web UI.
import express, { type Request, type Response, type NextFunction } from "express";
import type { Pool } from "pg";
import { config } from "./config";
import { pool } from "./db";
import { CiEvent } from "./events";
import { kafka } from "./kafka";
import { log } from "./log";

export type Publish = (ev: CiEvent) => Promise<void>;

export function createApp(db: Pool, publish: Publish) {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/healthz", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ ok: true });
  });

  app.post("/api/events", async (req, res) => {
    const parsed = CiEvent.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid event", issues: parsed.error.issues });
    await publish(parsed.data);
    res.status(202).json({ accepted: parsed.data.eventId });
  });

  // Failure groups, most recently seen first. Optional text search and repo filter.
  app.get("/api/groups", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : "";
    const repo = typeof req.query.repo === "string" ? req.query.repo : "";
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    // Pick the newest matching groups first (failure_groups_last_seen_idx), then count repos for just those
    // groups (failures_signature_created_at_idx). The old version joined and aggregated every failure row.
    const { rows } = await db.query(
      `SELECT g.signature, g.category, g.sample, g.first_seen, g.last_seen, g.occurrences, r.repos
         FROM failure_groups g
         CROSS JOIN LATERAL (
           SELECT COUNT(DISTINCT b.repo)::int AS repos
             FROM failures f JOIN builds b ON b.id = f.build_id
            WHERE f.signature = g.signature
         ) r
        WHERE ($1 = '' OR g.sample ILIKE '%' || $1 || '%')
          AND ($2 = '' OR EXISTS (
                SELECT 1 FROM failures f JOIN builds b ON b.id = f.build_id
                 WHERE f.signature = g.signature AND b.repo = $2))
        ORDER BY g.last_seen DESC
        LIMIT $3`,
      [q, repo, limit],
    );
    res.json(rows);
  });

  // One group plus its most recent occurrences with build context.
  app.get("/api/groups/:sig", async (req, res) => {
    const sig = String(req.params.sig);
    if (!/^[0-9a-f]{16}$/.test(sig)) return res.status(400).json({ error: "bad signature" });
    const group = await db.query("SELECT * FROM failure_groups WHERE signature = $1", [sig]);
    if (!group.rowCount) return res.status(404).json({ error: "not found" });
    const occ = await db.query(
      `SELECT f.id, f.line, f.created_at, b.repo, b.branch, b.commit_sha, b.job, b.duration_ms
         FROM failures f JOIN builds b ON b.id = f.build_id
        WHERE f.signature = $1
        ORDER BY f.created_at DESC
        LIMIT 50`,
      [sig],
    );
    res.json({ group: group.rows[0], occurrences: occ.rows });
  });

  // Failure rate per repo over the last 24 hours (by build start time).
  app.get("/api/stats", async (_req, res) => {
    const { rows } = await db.query(
      `SELECT repo, COUNT(*)::int AS builds,
              COUNT(*) FILTER (WHERE status = 'failure')::int AS failed
         FROM builds WHERE started_at > now() - interval '24 hours'
        GROUP BY repo ORDER BY failed DESC`,
    );
    res.json(rows);
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    log.error({ err }, "request failed");
    res.status(500).json({ error: "internal error" });
  });
  return app;
}

async function main() {
  const admin = kafka.admin();
  await admin.connect();
  if (!(await admin.listTopics()).includes(config.topic)) {
    await admin.createTopics({ topics: [{ topic: config.topic, numPartitions: 3 }] });
  }
  await admin.disconnect();
  const producer = kafka.producer();
  await producer.connect();
  const publish: Publish = async (ev) => {
    await producer.send({ topic: config.topic, messages: [{ key: ev.repo, value: JSON.stringify(ev) }] });
  };
  createApp(pool, publish).listen(config.port, () => log.info({ port: config.port }, "api listening"));
}

if (require.main === module) main();
