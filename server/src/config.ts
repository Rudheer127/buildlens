export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "postgres://buildlens:buildlens@127.0.0.1:5432/buildlens",
  kafkaBrokers: (process.env.KAFKA_BROKERS ?? "127.0.0.1:19092").split(","),
  topic: process.env.KAFKA_TOPIC ?? "ci-events",
  port: Number(process.env.PORT ?? 4000),
};
