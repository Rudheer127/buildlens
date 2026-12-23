import { z } from "zod";

// One CI job run as posted by a CI webhook (or scripts/generate.ts).
export const CiEvent = z.object({
  eventId: z.uuid(),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "owner/name"),
  branch: z.string().min(1).max(200),
  commit: z.string().regex(/^[0-9a-f]{7,40}$/),
  job: z.string().min(1).max(200),
  status: z.enum(["success", "failure"]),
  durationMs: z.number().int().nonnegative(),
  startedAt: z.iso.datetime({ offset: true }),
  log: z.string().max(200_000).default(""),
});
export type CiEvent = z.infer<typeof CiEvent>;
