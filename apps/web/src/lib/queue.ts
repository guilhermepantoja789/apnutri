import { Queue } from "bullmq";
import IORedis from "ioredis";

const url = process.env.REDIS_URL || "redis://127.0.0.1:6379";

let connection: IORedis | null = null;

export function getRedis() {
  if (!connection) {
    connection = new IORedis(url, { maxRetriesPerRequest: null });
  }
  return connection;
}

export const JOBS = {
  whatsapp: "whatsapp",
  reminders: "reminders",
  calendar: "calendar",
  followup: "followup",
  waitlist: "waitlist",
  push: "push",
  webhooks: "webhooks",
} as const;

export function webhooksQueue() {
  return new Queue(JOBS.webhooks, { connection: getRedis() });
}

export function whatsappQueue() {
  return new Queue(JOBS.whatsapp, { connection: getRedis() });
}

export function pushQueue() {
  return new Queue(JOBS.push, { connection: getRedis() });
}

export function calendarQueue() {
  return new Queue(JOBS.calendar, { connection: getRedis() });
}

export function waitlistQueue() {
  return new Queue(JOBS.waitlist, { connection: getRedis() });
}
