/** @type {Awaited<typeof import('@sentry/node')> | null} */
let sentryClient = null;
/** @type {import('@opentelemetry/sdk-node').NodeSDK | null} */
let otelSdk = null;

if (process.env.SENTRY_DSN) {
  const Sentry = await import('@sentry/node');
  Sentry.init({dsn: process.env.SENTRY_DSN, sendDefaultPii: false, skipOpenTelemetrySetup: true});
  sentryClient = Sentry;
}
if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  const {NodeSDK} = await import('@opentelemetry/sdk-node');
  const {getNodeAutoInstrumentations} = await import('@opentelemetry/auto-instrumentations-node');
  otelSdk = new NodeSDK({serviceName: 'makani-api', instrumentations: [getNodeAutoInstrumentations()]});
  otelSdk.start();
}

/** @param {unknown} error @param {Record<string, unknown>} [context] */
export function captureServerError(error, context) {
  if (!sentryClient) return;
  sentryClient.captureException(error, context ? {extra: context} : undefined);
}

export async function shutdownObservability() {
  if (otelSdk) {
    const sdk = otelSdk;
    otelSdk = null;
    await sdk.shutdown().catch(() => {});
  }
  if (sentryClient) {
    await sentryClient.close(2000).catch(() => {});
  }
}
