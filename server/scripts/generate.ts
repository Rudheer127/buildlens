// Posts realistic simulated CI job events to the API (default 300), so the pipeline can be exercised end to end.
// Usage: npx tsx scripts/generate.ts [count] [apiBase]
import { randomUUID } from "node:crypto";

const count = Number(process.argv[2] ?? 300);
const base = process.argv[3] ?? "http://localhost:4000";
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const n = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo));
const hex = (len: number) => Array.from({ length: len }, () => "0123456789abcdef"[n(0, 16)]).join("");

const repos = ["gpu-tools/perf-dashboard", "gpu-tools/sim-runner", "infra/build-cache", "web/triage-ui"];
const jobs = ["build", "unit-tests", "integration-tests", "lint", "e2e"];
const branches = ["main", "main", "main", `feature/${hex(4)}`, `fix/${hex(4)}`];

// Each template varies by numbers/paths/hashes but should collapse to one failure signature.
const failures: (() => string)[] = [
  () => `src/routes/run_${pick(["a", "b"])}.ts:${n(10, 300)}:${n(1, 40)} - error TS2322: Type 'string | undefined' is not assignable to type 'string'.`,
  () => `AssertionError: expected ${n(80, 99)} to equal 100 at tests/metrics.test.ts:${n(10, 90)}:${n(3, 20)}`,
  () => `FAIL tests/upload.test.ts > retries on 503 (${n(5000, 9000)}ms timed out)`,
  () => `Error: connect ETIMEDOUT 10.${n(0, 255)}.${n(0, 255)}.${n(1, 254)}:443`,
  () => `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory (pid ${n(1000, 99999)})`,
  () => `npm ERR! ERESOLVE could not resolve dependency peer react@"^${n(17, 19)}.0.0"`,
  () => `/home/runner/work/${hex(6)}/src/cache.ts:${n(10, 99)}:${n(1, 9)}  error  'tmp' is assigned a value but never used  no-unused-vars (eslint)`,
  () => `panic: runtime error: index out of range [${n(3, 9)}] with length ${n(0, 3)} at 0x${hex(8)}`,
];

async function main() {
  let ok = 0;
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const failed = Math.random() < 0.35;
    const log = failed
      ? [`Run ${hex(7)} started`, pick(failures)(), Math.random() < 0.3 ? pick(failures)() : "", "Process exited with code 1"].join("\n")
      : "All checks passed\nTests: 0 failed, 120 passed";
    const res = await fetch(`${base}/api/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: randomUUID(),
        repo: pick(repos),
        branch: pick(branches),
        commit: hex(40),
        job: pick(jobs),
        status: failed ? "failure" : "success",
        durationMs: n(20_000, 600_000),
        startedAt: new Date(now - n(0, 20 * 3600_000)).toISOString(),
        log,
      }),
    });
    if (res.status === 202) ok++;
    else console.error(res.status, await res.text());
  }
  console.log(`posted ${ok}/${count} events to ${base}`);
}

main();
