// Turns raw CI log text into failure groups: pick the failing lines, strip what varies between
// runs (numbers, hashes, paths, timestamps), and hash what's left so identical failures group together.
import { createHash } from "node:crypto";

const FAIL = /\b(error|errors|fail|failed|failure|exception|panic|fatal|timed? ?out|segmentation fault|killed|assertionerror)\b|npm err!/i;
const NOISE = /\b0 (errors?|failed|failures)\b|\bno errors?\b|--fail-fast|\berror(s)?: 0\b|elifecycle|exited with code/i;
const MAX_LINES_PER_BUILD = 5;

export function extractFailureLines(log: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of log.split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, "").trim();
    if (!line || !FAIL.test(line) || NOISE.test(line)) continue;
    const sig = signature(line);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(line.slice(0, 500));
    if (out.length === MAX_LINES_PER_BUILD) break;
  }
  return out;
}

export function normalize(line: string): string {
  return line
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?/g, "<ts>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b0x[0-9a-f]+\b/gi, "<hex>")
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi, "<hex>")
    .replace(/(?:[A-Za-z]:)?[\\/]?(?:[\w.@-]+[\\/])+([\w.@-]+)/g, "<path>/$1") // keep the file name, drop its directory
    .replace(/:\d+(:\d+)?\b/g, ":<n>")
    .replace(/\d+(\.\d+)?/g, "<n>")
    .replace(/\s+/g, " ")
    .trim();
}

export function signature(line: string): string {
  return createHash("sha1").update(normalize(line)).digest("hex").slice(0, 16);
}

const CATEGORIES: [string, RegExp][] = [
  ["resource", /out of memory|heap limit|\boom\b|\bkilled\b|enospc|no space left/i],
  ["dependency", /npm err|eresolve|could not resolve|module not found|cannot find module|404 not found/i],
  ["compile", /\berror TS\d+|syntax ?error|type error|compilation failed|cannot find name/i],
  ["lint", /eslint|prettier|\blint\b/i],
  ["infra", /econnreset|etimedout|econnrefused|timed? ?out|network|\b50[234]\b|rate limit/i],
  ["test", /assert|expected|test(s)? failed|\bFAIL\b|snapshot/i],
];

export function categorize(line: string): string {
  return CATEGORIES.find(([, rx]) => rx.test(line))?.[0] ?? "other";
}
