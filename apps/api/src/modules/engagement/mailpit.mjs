import {z} from 'zod';

const summary = z.object({messages: z.array(z.object({ID: z.string()}))});
const accepted = z.object({ID: z.string()});
const messageId = (/** @type {string} */ id) => `${id}@alerts.makani.test`;

/** @param {string} origin */
export function mailpitTransport(origin) {
  const url = new URL(origin);
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Mailpit transport requires a loopback test inbox');
  }
  return {
    /** @param {string} id @returns {Promise<string|null>} */
    async find(id) {
      const endpoint = new URL('/api/v1/search', url);
      endpoint.searchParams.set('query', 'message-id:' + messageId(id));
      const response = await fetch(endpoint, {signal: AbortSignal.timeout(5000), redirect: 'error'});
      if (!response.ok) throw new Error('Mailpit lookup failed');
      return summary.parse(await response.json()).messages[0]?.ID ?? null;
    },
    /** @param {string} id @param {{to: string, subject: string, text: string}} message */
    async send(id, {to, subject, text}) {
      const response = await fetch(new URL('/api/v1/send', url), {
        method: 'POST', signal: AbortSignal.timeout(5000), redirect: 'error',
        headers: {'Content-Type': 'application/json', 'Idempotency-Key': id},
        body: JSON.stringify({
          From: {Email: 'alerts@makani.test'}, To: [{Email: to}], Subject: subject, Text: text,
          Headers: {'Message-ID': '<' + messageId(id) + '>', 'X-Entity-Ref-ID': id},
        }),
      });
      if (!response.ok) throw new Error('Mailpit send failed');
      return accepted.parse(await response.json()).ID;
    },
  };
}
