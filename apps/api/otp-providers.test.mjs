import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp, scrubSensitiveText} from './src/app.mjs';
import {twilioSender, whatsappSender, withSmsFallback} from './src/modules/identity/otp-providers.mjs';

const message = {phone: '+201000000000', code: '123456', challengeId: 'fixture'};
const meta = {version: 'v27.0', phoneId: '10001', token: 'fixture', template: 'makani_otp', language: 'ar'};
const sms = {accountSid: 'fixture-account', apiKey: 'fixture-key', apiSecret: 'fixture-secret', messagingServiceSid: 'fixture-service'};

test('Meta can verify its webhook with the configured token and an exact plain-text challenge', async () => {
  const path = '/v1/webhooks/whatsapp';
  const url = `${path}?hub.mode=subscribe&hub.verify_token=verify-fixture&hub.challenge=00123`;
  const app = await createApp();
  const previousToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  try {
    await app.init();
    const api = app.getHttpAdapter().getInstance();
    delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    assert.equal((await api.inject(url)).statusCode, 503);
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'verify-fixture';
    const response = await api.inject(url);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body, '00123');
    assert.match(response.headers['content-type'], /^text\/plain/);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal((await api.inject(url.replace('verify-fixture', 'invalid'))).statusCode, 401);
    assert.equal((await api.inject(url.replace('subscribe', 'invalid'))).statusCode, 400);
    assert.equal((await api.inject(`${url}&hub.verify_token=duplicate`)).statusCode, 400);
    assert.equal(scrubSensitiveText(url), path);
  } finally {
    if (previousToken === undefined) delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    else process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = previousToken;
    await app.close();
  }
});

test('WhatsApp adapter submits an authentication template and passes the code to its copy button', async () => {
  let called = false;
  const sender = whatsappSender(meta, async (url, options) => {
    called = true;
    assert.equal(url, 'https://graph.facebook.com/v27.0/10001/messages');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.to, message.phone.slice(1));
    assert.equal(body.template.name, meta.template);
    assert.deepEqual(body.template.components.map((/** @type {{parameters:{text:string}[]}} */ item) => item.parameters[0].text),
      [message.code, message.code]);
    return new Response(null, {status: 200});
  });
  await sender.send(message);
  assert(called);
});

test('SMS fallback sends a form only after a definitive WhatsApp rejection', async () => {
  let smsCalls = 0;
  const fallback = twilioSender(sms, async (url, options) => {
    smsCalls++;
    assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/fixture-account/Messages.json');
    assert(options?.body instanceof URLSearchParams);
    assert.equal(options.body.get('To'), message.phone);
    assert.equal(options.body.get('MessagingServiceSid'), sms.messagingServiceSid);
    assert(options.body.get('Body')?.includes(message.code));
    return new Response(null, {status: 201});
  });
  await withSmsFallback(whatsappSender(meta, async () => new Response(null, {status: 400})), fallback).send(message);
  assert.equal(smsCalls, 1);
  await assert.rejects(withSmsFallback(whatsappSender(meta, async () => new Response(null, {status: 503})), fallback).send(message));
  assert.equal(smsCalls, 1);
});
