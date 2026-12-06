import {ServiceUnavailableException, UnauthorizedException} from '@nestjs/common';
import messages from '@makani/i18n/messages.json' with {type: 'json'};

/** @typedef {{phone: string, code: string}} Message */

class DeliveryRejected extends Error {}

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
    /** @param {Message} message */
    async send(message) {
      const parameter = {type: 'text', text: message.code};
      const response = await send(url, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: {Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({messaging_product: 'whatsapp', to: message.phone.slice(1), type: 'template',
          template: {name: settings.template, language: {code: settings.language}, components: [
            {type: 'body', parameters: [parameter]},
            {type: 'button', sub_type: 'url', index: '0', parameters: [parameter]},
          ]}}),
      });
      if (!response.ok) {
        if ([400, 401, 403, 404, 429].includes(response.status)) throw new DeliveryRejected('Meta rejected OTP submission');
        throw new Error('Meta submission status was inconclusive');
      }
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
    /** @param {Message} message */
    async send(message) {
      const response = await send(url, {method: 'POST', signal: AbortSignal.timeout(8000),
        headers: {Authorization: `Basic ${authorization}`},
        body: new URLSearchParams({To: message.phone, MessagingServiceSid: settings.messagingServiceSid,
          Body: messages.ar.otpSms.replace('{code}', message.code)}),
      });
      if (!response.ok) throw new Error('SMS submission did not succeed');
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
      await primary.send(message);
    } catch (error) {
      if (!fallback || !(error instanceof DeliveryRejected)) throw error;
      await fallback.send(message);
    }
  }};
}

export function configuredOtpSender() {
  const {WHATSAPP_GRAPH_VERSION: version, WHATSAPP_PHONE_NUMBER_ID: phoneId,
    WHATSAPP_ACCESS_TOKEN: token, WHATSAPP_OTP_TEMPLATE: template,
    WHATSAPP_OTP_LANGUAGE: language = 'ar', TWILIO_ACCOUNT_SID: accountSid,
    TWILIO_API_KEY: apiKey, TWILIO_API_SECRET: apiSecret, TWILIO_MESSAGING_SERVICE_SID: messagingServiceSid} = process.env;
  if (!version || !phoneId || !token || !template) throw new ServiceUnavailableException();
  const fallback = accountSid && apiKey && apiSecret && messagingServiceSid
    ? twilioSender({accountSid, apiKey, apiSecret, messagingServiceSid}) : undefined;
  return withSmsFallback(whatsappSender({version, phoneId, token, template, language}), fallback);
}

/** @param {string | undefined} token */
export async function requireOtpDelivery(token) {
  if (process.env.NODE_ENV !== 'production' && process.env.OTP_LOCAL_ENABLED === '1') return;
  const {OTP_DELIVERY_ENABLED, TURNSTILE_SECRET_KEY, TURNSTILE_HOSTNAME} = process.env;
  if (OTP_DELIVERY_ENABLED !== '1' || !TURNSTILE_SECRET_KEY || !TURNSTILE_HOSTNAME) throw new ServiceUnavailableException();
  if (!token) throw new UnauthorizedException();
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({secret: TURNSTILE_SECRET_KEY, response: token}),
  }).then(response => response.ok ? response.json() : null).catch(() => null);
  if (!result?.success || result.hostname !== TURNSTILE_HOSTNAME || result.action !== 'verify-phone') {
    throw new UnauthorizedException();
  }
}
