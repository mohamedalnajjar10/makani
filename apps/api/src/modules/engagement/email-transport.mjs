import {z} from 'zod';
import {mailpitTransport} from './mailpit.mjs';
import {localInbox} from './local-inbox.mjs';

const providerResponse = z.object({
  id: z.string().min(1).optional(),
  ID: z.string().min(1).optional(),
  messageId: z.string().min(1).optional(),
});

/**
 * Production HTTP transactional email transport (compatible with Resend / webhook email APIs).
 * Sends authenticated JSON payloads with deterministic Idempotency-Key and Message-ID headers.
 * @param {{endpoint: string, apiKey: string, from: string, lookupEndpoint?: string, allowInsecureLoopback?: boolean, fetchImpl?: typeof fetch}} config
 */
export function httpEmailTransport(config) {
  const sendUrl = new URL(config.endpoint);
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(sendUrl.hostname);
  if (sendUrl.protocol !== 'https:' && !(config.allowInsecureLoopback && isLoopback)) {
    throw new Error('Production email transport requires an HTTPS endpoint');
  }
  if (!config.apiKey || !config.from) {
    throw new Error('Production email transport requires EMAIL_PROVIDER_API_KEY and EMAIL_FROM');
  }
  const lookupUrl = config.lookupEndpoint ? new URL(config.lookupEndpoint) : null;
  if (lookupUrl && lookupUrl.protocol !== 'https:' && !(config.allowInsecureLoopback && ['localhost', '127.0.0.1', '[::1]'].includes(lookupUrl.hostname))) {
    throw new Error('Production email lookup endpoint requires HTTPS');
  }
  const domain = config.from.includes('@') ? config.from.split('@')[1].replace(/[>\s].*$/, '') : 'makani.eg';
  const fetchFn = config.fetchImpl ?? fetch;

  return {
    /** @param {string} id @returns {Promise<string | null>} */
    async find(id) {
      if (!lookupUrl) return null;
      const endpoint = new URL(lookupUrl.href);
      endpoint.searchParams.set('idempotencyKey', id);
      const response = await fetchFn(endpoint, {
        headers: {Authorization: `Bearer ${config.apiKey}`},
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Email provider lookup failed (${response.status})`);
      const parsed = providerResponse.parse(await response.json());
      return parsed.id ?? parsed.ID ?? parsed.messageId ?? null;
    },

    /** @param {string} id @param {{to: string, subject: string, text: string}} message */
    async send(id, {to, subject, text}) {
      const response = await fetchFn(sendUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          'Idempotency-Key': id,
        },
        body: JSON.stringify({
          from: config.from,
          to: [to],
          subject,
          text,
          headers: {
            'Message-ID': `<${id}@${domain}>`,
            'X-Entity-Ref-ID': id,
          },
        }),
      });
      if (!response.ok) throw new Error(`Email provider rejected delivery (${response.status})`);
      const parsed = providerResponse.parse(await response.json());
      const providerId = parsed.id ?? parsed.ID ?? parsed.messageId;
      if (!providerId) throw new Error('Email provider response missing message id');
      return providerId;
    },
  };
}

/**
 * Resolves the active email transport for the current environment.
 * Production strictly requires EMAIL_PROVIDER_URL + EMAIL_PROVIDER_API_KEY + EMAIL_FROM
 * and refuses Mailpit or local-file inbox transports.
 */
export async function configuredEmailTransport() {
  const endpoint = process.env.EMAIL_PROVIDER_URL;
  if (endpoint) {
    return httpEmailTransport({
      endpoint,
      apiKey: process.env.EMAIL_PROVIDER_API_KEY ?? '',
      from: process.env.EMAIL_FROM ?? '',
      lookupEndpoint: process.env.EMAIL_PROVIDER_LOOKUP_URL || undefined,
      allowInsecureLoopback: process.env.EMAIL_ALLOW_LOOPBACK_HTTP === '1' || process.env.NODE_ENV !== 'production',
    });
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Missing production email configuration: set EMAIL_PROVIDER_URL, EMAIL_PROVIDER_API_KEY, and EMAIL_FROM');
  }
  if (process.env.MAKANI_LOCAL_INBOX) {
    return localInbox(process.env.MAKANI_LOCAL_INBOX);
  }
  return mailpitTransport(process.env.MAILPIT_URL || 'http://127.0.0.1:18025');
}
