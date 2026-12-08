import {createHmac, timingSafeEqual} from 'node:crypto';
import {ServiceUnavailableException, UnauthorizedException} from '@nestjs/common';
import messages from '@makani/i18n/messages.json' with {type: 'json'};

/** @typedef {{challengeId: string, phone: string, code: string}} Message */
/** @typedef {{status: 'accepted' | 'submitted', messageId?: string | null} | void} SendReceipt */

export class DeliveryRejected extends Error {}
export class DeliveryInconclusive extends Error {}

/**
 * @param {{version: string, phoneId: string, token: string, template: string, language: string}} settings
 * @param {typeof fetch} [send]
 */
export function whatsappSender(settings, send = fetch) {
  if (!/^v\d+\.\d+$/.test(settings.version) || !/^\d+$/.test(settings.phoneId)) {
    throw new Error('Invalid Meta WhatsApp configuration');
  }
  const url = `https://graph.facebook.com/${settings.version}/${settings.phoneId}/messages`;
  return {
    /** @param {Message} message @returns {Promise<{status: 'accepted', messageId: string | null}>} */
    async send(message) {
      const parameter = {type: 'text', text: message.code};
      let response;
      try {
        response = await send(url, {
          method: 'POST', signal: AbortSignal.timeout(8000),
          headers: {Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json'},
          body: JSON.stringify({messaging_product: 'whatsapp', to: message.phone.slice(1), type: 'template',
            template: {name: settings.template, language: {code: settings.language}, components: [
              {type: 'body', parameters: [parameter]},
              {type: 'button', sub_type: 'url', index: '0', parameters: [parameter]},
            ]}}),
        });
      } catch {
        throw new DeliveryInconclusive('Meta submission status was inconclusive');
      }
      if (!response.ok) {
        if ([400, 401, 403, 404, 429].includes(response.status)) throw new DeliveryRejected('Meta rejected OTP submission');
        throw new DeliveryInconclusive('Meta submission status was inconclusive');
      }
      const payload = await response.json().catch(() => null);
      const messageId = typeof payload?.messages?.[0]?.id === 'string' ? payload.messages[0].id : null;
      return {status: 'accepted', messageId};
    },
  };
}

/**
 * @param {{accountSid: string, apiKey: string, apiSecret: string, messagingServiceSid: string}} settings
 * @param {typeof fetch} [send]
 */
export function twilioSender(settings, send = fetch) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(settings.accountSid)}/Messages.json`;
  const authorization = Buffer.from(`${settings.apiKey}:${settings.apiSecret}`).toString('base64');
  return {
    /** @param {Message} message @returns {Promise<{status: 'submitted'}>} */
    async send(message) {
      let response;
      try {
        response = await send(url, {method: 'POST', signal: AbortSignal.timeout(8000),
          headers: {Authorization: `Basic ${authorization}`},
          body: new URLSearchParams({To: message.phone, MessagingServiceSid: settings.messagingServiceSid,
            Body: messages.ar.otpSms.replace('{code}', message.code)}),
        });
      } catch {
        throw new Error('SMS submission did not succeed');
      }
      if (!response.ok) throw new Error('SMS submission did not succeed');
      return {status: 'submitted'};
    },
  };
}

/**
 * @param {import('./otp-delivery.mjs').OtpSender} primary
 * @param {import('./otp-delivery.mjs').OtpSender} [fallback]
 * @returns {import('./otp-delivery.mjs').OtpSender}
 */
export function withSmsFallback(primary, fallback) {
  return {async send(message) {
    try {
      return await primary.send(message);
    } catch (error) {
      if (!fallback || !(error instanceof DeliveryRejected)) throw error;
      return await fallback.send(message);
    }
  }};
}

export function configuredOtpAdapters() {
  const {WHATSAPP_GRAPH_VERSION: version, WHATSAPP_PHONE_NUMBER_ID: phoneId,
    WHATSAPP_ACCESS_TOKEN: token, WHATSAPP_OTP_TEMPLATE: template,
    WHATSAPP_OTP_LANGUAGE: language = 'ar', TWILIO_ACCOUNT_SID: accountSid,
    TWILIO_API_KEY: apiKey, TWILIO_API_SECRET: apiSecret, TWILIO_MESSAGING_SERVICE_SID: messagingServiceSid} = process.env;
  if (!version || !phoneId || !token || !template) throw new ServiceUnavailableException();
  const sms = accountSid && apiKey && apiSecret && messagingServiceSid
    ? twilioSender({accountSid, apiKey, apiSecret, messagingServiceSid}) : undefined;
  return {whatsapp: whatsappSender({version, phoneId, token, template, language}), sms};
}

export function configuredOtpSender() {
  const {whatsapp, sms} = configuredOtpAdapters();
  return withSmsFallback(whatsapp, sms);
}

/**
 * Verifies Meta X-Hub-Signature-256 HMAC header over the raw request payload.
 * @param {Buffer | string | undefined} rawBody
 * @param {string | undefined} signatureHeader
 * @param {string | undefined} appSecret
 */
export function verifyWhatsappWebhookSignature(rawBody, signatureHeader, appSecret = process.env.WHATSAPP_APP_SECRET) {
  if (!appSecret) throw new ServiceUnavailableException();
  if (!rawBody || !signatureHeader || !/^sha256=[a-f0-9]{64}$/i.test(signatureHeader)) {
    throw new UnauthorizedException();
  }
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const provided = Buffer.from(signatureHeader.slice(7), 'hex');
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    throw new UnauthorizedException();
  }
}

/**
 * Extracts message delivery statuses from a Meta Cloud API webhook payload.
 * @param {unknown} payload
 * @returns {Array<{messageId: string, status: 'sent' | 'delivered' | 'read' | 'failed'}>}
 */
export function extractWhatsappStatuses(payload) {
  /** @type {Array<{messageId: string, status: 'sent' | 'delivered' | 'read' | 'failed'}>} */
  const updates = [];
  if (!payload || typeof payload !== 'object') return updates;
  const entries = /** @type {{entry?: unknown[]}} */ (payload).entry;
  if (!Array.isArray(entries)) return updates;
  for (const entry of entries) {
    const changes = /** @type {{changes?: unknown[]}} */ (entry)?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const statuses = /** @type {{value?: {statuses?: unknown[]}}} */ (change)?.value?.statuses;
      if (!Array.isArray(statuses)) continue;
      for (const item of statuses) {
        const record = /** @type {{id?: unknown, status?: unknown}} */ (item);
        if (typeof record?.id === 'string' && (record.status === 'sent' || record.status === 'delivered' ||
          record.status === 'read' || record.status === 'failed')) {
          updates.push({messageId: record.id, status: record.status});
        }
      }
    }
  }
  return updates;
}

/**
 * @param {string | undefined} token
 * @param {typeof fetch} [verifyFetch]
 */
export async function requireOtpDelivery(token, verifyFetch = fetch) {
  if (process.env.NODE_ENV !== 'production' && process.env.OTP_LOCAL_ENABLED === '1') return 'local';
  const {OTP_DELIVERY_ENABLED, TURNSTILE_SECRET_KEY, TURNSTILE_HOSTNAME} = process.env;
  if (OTP_DELIVERY_ENABLED !== '1' || !TURNSTILE_SECRET_KEY || !TURNSTILE_HOSTNAME) throw new ServiceUnavailableException();
  if (!token) throw new UnauthorizedException();
  const verifyUrl = process.env.NODE_ENV === 'test' && process.env.TURNSTILE_VERIFY_URL
    ? process.env.TURNSTILE_VERIFY_URL
    : 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  const result = await verifyFetch(verifyUrl, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({secret: TURNSTILE_SECRET_KEY, response: token}),
  }).then(response => response.ok ? response.json() : null).catch(() => null);
  if (!result?.success || result.hostname !== TURNSTILE_HOSTNAME || result.action !== 'verify-phone') {
    throw new UnauthorizedException();
  }
  return 'live';
}
