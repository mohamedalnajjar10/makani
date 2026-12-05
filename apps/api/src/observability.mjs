if (process.env.SENTRY_DSN) {
  const Sentry = await import('@sentry/node');
  Sentry.init({dsn:process.env.SENTRY_DSN,sendDefaultPii:false,skipOpenTelemetrySetup:true});
}
if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  const {NodeSDK} = await import('@opentelemetry/sdk-node');
  const {getNodeAutoInstrumentations} = await import('@opentelemetry/auto-instrumentations-node');
  const sdk = new NodeSDK({serviceName:'makani-api',instrumentations:[getNodeAutoInstrumentations()]});
  sdk.start();
  process.once('SIGTERM', () => void sdk.shutdown());
}
