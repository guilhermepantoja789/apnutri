import { Queue, type JobsOptions } from "bullmq";
import IORedis from "ioredis";
import { sanitizeLogError } from "@apnutri/db";

const url = process.env.REDIS_URL || "redis://127.0.0.1:6379";

let connection: IORedis | null = null;
const queues = new Map<string, Queue>();

const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: { age: 86_400, count: 1000 },
  removeOnFail: { age: 604_800, count: 5000 },
};

export function getRedis() {
  if (!connection) {
    connection = new IORedis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    connection.on("error", (err) => {
      console.error("[redis] erro de conexão:", sanitizeLogError(err));
    });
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

function getSingletonQueue(name: string): Queue {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, {
      connection: getRedis(),
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    queues.set(name, q);
  }
  return q;
}

export function webhooksQueue() {
  return getSingletonQueue(JOBS.webhooks);
}

export function whatsappQueue() {
  return getSingletonQueue(JOBS.whatsapp);
}

export function pushQueue() {
  return getSingletonQueue(JOBS.push);
}

export function calendarQueue() {
  return getSingletonQueue(JOBS.calendar);
}

export function waitlistQueue() {
  return getSingletonQueue(JOBS.waitlist);
}
