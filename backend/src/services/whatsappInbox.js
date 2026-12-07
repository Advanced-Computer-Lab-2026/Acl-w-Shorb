import { randomUUID } from 'node:crypto';
import WhatsAppInboundMessage from '../models/WhatsAppInboundMessage.js';
import { sendWhatsAppText } from './whatsappDelivery.js';
import { recordReminderWindow } from './whatsappReminders.js';
import { replyToWhatsApp } from './whatsappService.js';

const DAY = 24 * 60 * 60_000;
const PROCESSING_LEASE = 120_000;
const SENDING_LEASE = 30_000;
const MAX_ATTEMPTS = 4;
const durable = { writeConcern: { w: 'majority' } };

export async function enqueueWhatsAppMessage(message, receivedAt = new Date()) {
  const { id, from, from_user_id: userId, timestamp } = message;
  const sentAt = /^\d+$/.test(String(timestamp ?? '')) ? Number(timestamp) * 1000 : NaN;
  const start = sentAt > 0 && sentAt <= +receivedAt ? sentAt : +receivedAt;
  try {
    await WhatsAppInboundMessage.updateOne({ _id: id }, {
      $setOnInsert: {
        // Keep just the fields required for this message. The payload is removed when it finishes.
        message: {
          ...(typeof from === 'string' && from && { from }),
          ...(typeof userId === 'string' && userId && { from_user_id: userId }),
          timestamp, text: { body: message.text.body.slice(0, 3000).toWellFormed() },
        },
        state: 'queued', receivedAt, readyAt: receivedAt, attempt: 0,
        replyBy: new Date(start + DAY), expiresAt: new Date(+receivedAt + 8 * DAY),
      },
    }, { ...durable, upsert: true });
  } catch (error) {
    // The built-in unique _id index also covers upserts racing across server instances.
    if (error?.code !== 11000) throw error;
  }
}

function finished(state) {
  return { $set: { state }, $unset: { message: 1, claim: 1, readyAt: 1, replyBy: 1 } };
}

async function retryOrFinish(job, scope, clock) {
  const readyAt = new Date(+clock() + 5_000 * 2 ** (job.attempt - 1));
  const update = job.attempt >= MAX_ATTEMPTS || readyAt >= job.replyBy
    ? finished('failed') : { $set: { state: 'queued', readyAt }, $unset: { claim: 1 } };
  await WhatsAppInboundMessage.updateOne(scope, update, durable);
}

export async function processNextWhatsAppMessage({
  clock = () => new Date(), reply = replyToWhatsApp, send = sendWhatsAppText, recordWindow = recordReminderWindow,
} = {}) {
  const now = clock();
  const claim = randomUUID();
  const job = await WhatsAppInboundMessage.findOneAndUpdate({
    state: { $in: ['queued', 'processing'] }, readyAt: { $lte: now },
    replyBy: { $gt: now }, attempt: { $lt: MAX_ATTEMPTS },
  }, {
    $set: { state: 'processing', claim, readyAt: new Date(+now + PROCESSING_LEASE) }, $inc: { attempt: 1 },
  }, { ...durable, sort: { readyAt: 1 }, returnDocument: 'after' }).lean();
  if (!job) return false;

  const processing = { _id: job._id, claim, state: 'processing' };
  const message = { ...job.message, id: job._id };
  let answer;
  try {
    await recordWindow(message, now);
    answer = await reply(message, job.receivedAt);
  } catch {
    await retryOrFinish(job, processing, clock);
    return true;
  }

  if (answer === null) {
    await WhatsAppInboundMessage.updateOne(processing, finished('ignored'), durable);
    return true;
  }

  const sendAt = clock();
  if (job.replyBy <= sendAt) {
    await WhatsAppInboundMessage.updateOne(processing, finished('failed'), durable);
    return true;
  }
  // Once sending is committed, a crash or ambiguous failure must never reclaim this job.
  const { matchedCount } = await WhatsAppInboundMessage.updateOne({ ...processing, readyAt: { $gt: sendAt } }, {
    $set: { state: 'sending', readyAt: new Date(+sendAt + SENDING_LEASE) },
  }, durable);
  if (!matchedCount) return true;

  const sending = { _id: job._id, claim, state: 'sending' };
  let status;
  try {
    status = await send(message.from ? { to: message.from } : { recipient: message.from_user_id }, answer);
  } catch {
    // The request may have reached WhatsApp even when no HTTP response arrives.
    await WhatsAppInboundMessage.updateOne(sending, finished('uncertain'), durable);
    return true;
  }
  if (status === 429) await retryOrFinish(job, sending, clock);
  else {
    const state = status >= 200 && status < 300 ? 'sent' : status >= 500 ? 'uncertain' : 'failed';
    await WhatsAppInboundMessage.updateOne(sending, finished(state), durable);
    if (state !== 'sent') console.error(`WhatsApp inbox reply ${state} (HTTP ${status}).`);
  }
  return true;
}

export function startWhatsAppInbox() {
  if (!process.env.WHATSAPP_PHONE_NUMBER_ID || !process.env.WHATSAPP_ACCESS_TOKEN) return;
  let running = false;
  let cleanupAt = 0;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      if (+now >= cleanupAt) {
        await WhatsAppInboundMessage.updateMany({ state: 'sending', readyAt: { $lte: now } }, finished('uncertain'), durable);
        await WhatsAppInboundMessage.updateMany({
          state: { $in: ['queued', 'processing'] },
          $or: [{ replyBy: { $lte: now } }, { attempt: { $gte: MAX_ATTEMPTS }, readyAt: { $lte: now } }],
        }, finished('failed'), durable);
        cleanupAt = +now + 60_000;
      }
      await processNextWhatsAppMessage();
    } catch (error) {
      console.error(`WhatsApp inbox worker failed (${error.name}).`);
    } finally {
      running = false;
    }
  }
  void tick();
  setInterval(tick, 1000).unref();
}
