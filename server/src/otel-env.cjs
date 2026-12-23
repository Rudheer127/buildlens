// Defaults for the OpenTelemetry auto-instrumentation register hook (overridable from the shell).
// Traces, metrics and logs all go over OTLP/HTTP to the local grafana/otel-lgtm container.
const d = {
  KAFKAJS_NO_PARTITIONER_WARNING: "1",
  OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318",
  OTEL_EXPORTER_OTLP_PROTOCOL: "http/protobuf",
  OTEL_TRACES_EXPORTER: "otlp",
  OTEL_METRICS_EXPORTER: "otlp",
  OTEL_LOGS_EXPORTER: "otlp",
  OTEL_METRIC_EXPORT_INTERVAL: "5000",
  OTEL_NODE_RESOURCE_DETECTORS: "env,host,process",
  OTEL_SERVICE_NAME: process.argv.some((a) => a.includes("worker")) ? "buildlens-worker" : "buildlens-api",
};
for (const [k, v] of Object.entries(d)) process.env[k] ??= v;
