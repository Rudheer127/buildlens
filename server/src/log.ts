import pino from "pino";

// pino is auto-instrumented: each record carries trace_id/span_id and is exported to Loki over OTLP.
export const log = pino({ level: process.env.LOG_LEVEL ?? "info" });
