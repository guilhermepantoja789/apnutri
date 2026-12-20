import webpush from "web-push";
import { assertSafeUrl, decryptSecret, prisma } from "@apnutri/db";

export const ALLOWED_PUSH_HOST_PATTERNS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^updates-autopush\.stage\.mozaws\.net$/,
  /^web\.push\.apple\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
  /^wns2-[a-z0-9-]+\.notify\.windows\.com$/,
];

export async function assertValidPushEndpoint(endpoint: string): Promise<URL> {
  return assertSafeUrl(endpoint, {
    allowHttp: false,
    allowPrivate: false,
    allowedHostPatterns: ALLOWED_PUSH_HOST_PATTERNS,
  });
}

function configured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublic() {
  return process.env.VAPID_PUBLIC_KEY || "";
}

function setup() {
  if (!configured()) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:nutri@localhost",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  return true;
}

export async function sendPushToUser(userId: string, title: string, body: string, url = "/conta") {
  if (!setup()) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await assertValidPushEndpoint(s.endpoint);
        await webpush.sendNotification(
          {
            endpoint: s.endpoint,
            keys: { p256dh: decryptSecret(s.p256dh), auth: decryptSecret(s.auth) },
          },
          JSON.stringify({ title, body, url }),
        );
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
        }
      }
    }),
  );
}
