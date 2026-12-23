import { describe, expect, it } from "vitest";
import { categorize, extractFailureLines, normalize, signature } from "./signature";

describe("normalize/signature", () => {
  it("groups the same error across runs with different numbers, paths, hashes and times", () => {
    const a = "2026-12-20T10:01:02Z src/app/user.ts:42:7 - error TS2322: Type 'number' is not assignable (commit 3f9a2bc)";
    const b = "2026-12-23T18:44:09Z /home/runner/work/x/src/app/user.ts:88:3 - error TS2322: Type 'number' is not assignable (commit 9e01d7a)";
    expect(signature(a)).toBe(signature(b));
  });

  it("keeps different files and different errors apart", () => {
    expect(signature("src/a.ts:1:1 error TS2322")).not.toBe(signature("src/b.ts:1:1 error TS2322"));
    expect(signature("FAIL tests/login.test.ts")).not.toBe(signature("FAIL tests/signup.test.ts"));
  });

  it("replaces uuids and hex addresses", () => {
    expect(normalize("panic at 0x7ffd1234 req 123e4567-e89b-12d3-a456-426614174000")).toBe("panic at <hex> req <uuid>");
  });
});

describe("extractFailureLines", () => {
  it("picks failing lines, skips summaries that report zero failures, and dedupes per build", () => {
    const log = [
      "Running 42 tests",
      "Tests: 0 failed, 42 passed",
      "\x1b[31mFAIL\x1b[0m tests/cart.test.ts > checkout > applies coupon",
      "AssertionError: expected 90 to equal 100",
      "AssertionError: expected 12 to equal 15",
      "npm ERR! code ELIFECYCLE",
      "npm ERR! ERESOLVE could not resolve dependency",
      "Process exited with code 1",
    ].join("\n");
    expect(extractFailureLines(log)).toEqual([
      "FAIL tests/cart.test.ts > checkout > applies coupon",
      "AssertionError: expected 90 to equal 100",
      "npm ERR! ERESOLVE could not resolve dependency",
    ]);
  });

  it("caps lines per build", () => {
    const log = Array.from({ length: 20 }, (_, i) => `error in module_${String.fromCharCode(97 + i)}`).join("\n");
    expect(extractFailureLines(log)).toHaveLength(5);
  });
});

describe("categorize", () => {
  it.each([
    ["src/x.ts:3:1 - error TS2304: Cannot find name 'foo'", "compile"],
    ["AssertionError: expected 3 to equal 4", "test"],
    ["FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory", "resource"],
    ["npm ERR! ERESOLVE could not resolve dependency", "dependency"],
    ["Error: connect ETIMEDOUT 10.0.0.12:443", "infra"],
    ["error  'x' is assigned a value but never used  no-unused-vars (eslint)", "lint"],
    ["Error: something odd", "other"],
  ])("%s -> %s", (line, cat) => expect(categorize(line)).toBe(cat));
});
