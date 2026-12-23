// Applies server/migrations/*.sql in name order, once each (tracked in schema_migrations).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pool } from "./db";

export async function migrate(): Promise<string[]> {
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
  const done = new Set((await pool.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const dir = join(__dirname, "..", "migrations");
  const applied: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(readFileSync(join(dir, file), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      applied.push(file);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  return applied;
}

if (require.main === module) {
  migrate()
    .then((a) => console.log(a.length ? `applied: ${a.join(", ")}` : "up to date"))
    .finally(() => pool.end());
}
