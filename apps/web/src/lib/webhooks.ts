import { webhooksQueue } from "./queue";

export type WebhookEventName =
  | "appointment.created"
  | "appointment.cancelled"
  | "appointment.completed"
  | "payment.submitted"
  | "payment.paid"
  | "mealplan.published"
  | "measurement.recorded"
  | "followup.completed"
  | "direct_message.created"
  | "test.ping";

export async function emitWebhookEvent(event: WebhookEventName, payload: Record<string, unknown>) {
  await webhooksQueue()
    .add(
      event,
      { event, payload },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 3000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    )
    .catch(() => null);
}
