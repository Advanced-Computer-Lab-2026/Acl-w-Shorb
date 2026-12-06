import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { replyToWhatsApp } from '../services/whatsappService.js';
import { sendWhatsAppText } from '../services/whatsappDelivery.js';
import { recordReminderWindow } from '../services/whatsappReminders.js';

const router = express.Router();

router.get('/', (req, res) => {
  const { WHATSAPP_WEBHOOK_VERIFY_TOKEN: verifyToken } = process.env;
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;

  if (!verifyToken || mode !== 'subscribe' || token !== verifyToken || typeof challenge !== 'string') {
    return res.sendStatus(403);
  }

  return res.type('text/plain').send(challenge);
});

function hasValidSignature(body, signature, appSecret) {
  if (!Buffer.isBuffer(body) || !/^sha256=[a-f0-9]{64}$/i.test(signature ?? '')) return false;

  const expected = createHmac('sha256', appSecret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  const {
    WHATSAPP_APP_SECRET: appSecret,
    WHATSAPP_PHONE_NUMBER_ID: phoneNumberId,
    WHATSAPP_ACCESS_TOKEN: accessToken,
  } = process.env;

  if (!appSecret || !phoneNumberId || !accessToken) return res.sendStatus(503);
  if (!hasValidSignature(req.body, req.get('X-Hub-Signature-256'), appSecret)) return res.sendStatus(403);

  let event;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.sendStatus(400);
  }

  if (event?.object !== 'whatsapp_business_account') return res.sendStatus(200);

  const messages = (event.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .filter(({ field, value }) => field === 'messages' && value?.metadata?.phone_number_id === phoneNumberId)
    .flatMap(({ value }) => value.messages ?? []);

  try {
    for (const message of messages) {
      const text = message.text?.body;
      if (message.type !== 'text' || typeof text !== 'string' || (!message.from && !message.from_user_id)) continue;

      const destination = message.from ? { to: message.from } : { recipient: message.from_user_id };
      const now = new Date();
      await recordReminderWindow(message, now);
      const onDelivered = [];
      const reply = await replyToWhatsApp(message, now, (callback) => onDelivered.push(callback));
      const status = await sendWhatsAppText(destination, reply);
      if (status < 200 || status >= 300) {
        console.error(`WhatsApp rejected the reply (HTTP ${status}).`);
        return res.sendStatus(502);
      }
      const results = await Promise.allSettled(onDelivered.map((callback) => Promise.resolve().then(callback)));
      if (results.some(({ status }) => status === 'rejected')) console.error('Could not update the WhatsApp change-summary cursor.');
    }
  } catch {
    console.error('Could not process the WhatsApp webhook or send its reply.');
    return res.sendStatus(502);
  }

  return res.sendStatus(200);
});

export default router;
