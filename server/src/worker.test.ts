// Integration test against the real PostgreSQL from docker-compose. Skipped when the DB is not reachable,
// unless REQUIRE_DB is set (CI), where an unreachable DB fails the run instead of hiding it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "./db";
import { migrate } from "./migrate";
import { processEvent } from "./worker";

describe("processEvent (PostgreSQL)", () => {
  let up = false;
  const repo = `test/${randomUUID().slice(0, 8)}`;
  const ev = (log: string, status: "failure" | "success" = "failure") => ({
    eventId: randomUUID(), repo, branch: "main", commit: "abcdef1", job: "unit-tests", status,
    durationMs: 1000, startedAt: new Date().toISOString(), log,
  });

  beforeAll(async () => {
    up = await pool.query("SELECT 1").then(() => true, (e) => (console.error("DB unreachable:", e.code ?? e.name, e.errors?.map((x: Error) => x.message) ?? e.message), false));
    if (!up && process.env.REQUIRE_DB) throw new Error("REQUIRE_DB is set but PostgreSQL is unreachable");
    if (up) await migrate();
  });
  afterAll(async () => {
    if (up) {
      await pool.query("DELETE FROM builds WHERE repo = $1", [repo]);
      await pool.query("DELETE FROM failure_groups g WHERE NOT EXISTS (SELECT 1 FROM failures f WHERE f.signature = g.signature)");
    }
    await pool.end();
  });

  it("groups the same failure from two builds and ignores a redelivered event", async (ctx) => {
    if (!up) ctx.skip();
    const first = ev("src/a.ts:10:2 - error TS2322: bad type");
    expect(await processEvent(pool, first)).toBe("inserted");
    expect(await processEvent(pool, first)).toBe("duplicate");
    expect(await processEvent(pool, ev("src/a.ts:99:7 - error TS2322: bad type"))).toBe("inserted");

    const { rows } = await pool.query(
      `SELECT f.signature, COUNT(*)::int AS n FROM failures f JOIN builds b ON b.id = f.build_id
        WHERE b.repo = $1 GROUP BY f.signature`, [repo]);
    expect(rows).toHaveLength(1);
    expect(rows[0].n).toBe(2);
  });

  it("stores successful builds without failure rows", async (ctx) => {
    if (!up) ctx.skip();
    await processEvent(pool, ev("All checks passed", "success"));
    const { rows } = await pool.query("SELECT status FROM builds WHERE repo = $1 AND status = 'success'", [repo]);
    expect(rows).toHaveLength(1);
  });
});
