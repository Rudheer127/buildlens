// API contract tests with an in-memory publisher (no Kafka needed).
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createApp } from "./api";

const published: unknown[] = [];
const app = createApp({ query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool, async (ev) => {
  published.push(ev);
});

describe("POST /api/events", () => {
  const valid = {
    eventId: randomUUID(), repo: "gpu-tools/sim-runner", branch: "main", commit: "3f9a2bc", job: "build",
    status: "failure", durationMs: 1200, startedAt: "2026-12-23T10:00:00Z", log: "error TS2322",
  };

  it("accepts a valid event and publishes it", async () => {
    const res = await request(app).post("/api/events").send(valid);
    expect(res.status).toBe(202);
    expect(published).toHaveLength(1);
  });

  it("rejects malformed events with 400 and does not publish", async () => {
    const res = await request(app).post("/api/events").send({ ...valid, commit: "not-a-sha", durationMs: -5 });
    expect(res.status).toBe(400);
    expect(published).toHaveLength(1);
  });
});

describe("GET /api/groups/:sig", () => {
  it("rejects a malformed signature", async () => {
    expect((await request(app).get("/api/groups/nope")).status).toBe(400);
  });
  it("returns 404 for an unknown group", async () => {
    expect((await request(app).get("/api/groups/0123456789abcdef")).status).toBe(404);
  });
});
