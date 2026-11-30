import { db } from "@/db";
import { alertEvents, portalProducts, pushDeliveries, pushSettings, pushSubscriptions, serviceSchedules, tradeEntries } from "@/db/schema";
import { businessDate, formatDate } from "@/lib/workspace";
import { and, asc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import * as webPush from "web-push";

const settingsId = "main";
const maxAttempts = 4;
const dayMs = 86_400_000;

function pushEndpoint(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 1800) return null;
  try {
    const url = new URL(input);
    const host = url.hostname;
    const allowed = host === "fcm.googleapis.com" || host === "android.googleapis.com" ||
      host === "push.services.mozilla.com" || host.endsWith(".push.services.mozilla.com") ||
      host === "push.apple.com" || host.endsWith(".push.apple.com") ||
      host === "notify.windows.com" || host.endsWith(".notify.windows.com") ||
      host === "wns.windows.com" || host.endsWith(".wns.windows.com");
    return allowed && url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash && url.pathname !== "/"
      ? url.href : null;
  } catch {
    return null;
  }
}

function safeKey(input: unknown, bytes: number) {
  if (typeof input !== "string" || !/^[a-zA-Z0-9_-]+$/.test(input) || input.length > 100) return null;
  const decoded = Buffer.from(input, "base64url");
  return decoded.length === bytes && decoded.toString("base64url") === input && (bytes !== 65 || decoded[0] === 4) ? input : null;
}

export class PushInputError extends Error {}

async function readPushSettings() {
  const [settings] = await db.select().from(pushSettings).where(eq(pushSettings.id, settingsId)).limit(1);
  return settings;
}

function defaultSubject(origin: string) {
  const url = new URL(origin);
  return url.protocol === "https:" && url.hostname !== "localhost" && url.hostname.includes(".") ? url.origin : "mailto:notifications@vyapardesk.example";
}

export async function getPushPublicKey(origin: string) {
  const settings = await readPushSettings();
  if (settings) return settings.publicKey;
  const pair = webPush.generateVAPIDKeys();
  const [created] = await db.insert(pushSettings).values({ id: settingsId, subject: defaultSubject(origin), ...pair })
    .onConflictDoNothing().returning({ publicKey: pushSettings.publicKey });
  const publicKey = created?.publicKey ?? (await readPushSettings())?.publicKey;
  if (!publicKey) throw new Error("Unable to configure notification keys");
  return publicKey;
}

export async function changePushSubscription(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new PushInputError("Choose a valid notification setting.");
  const data = input as Record<string, unknown>;
  if (data.action === "unsubscribe") {
    const endpoint = pushEndpoint(data.endpoint);
    if (!endpoint) throw new PushInputError("This device subscription isn’t valid.");
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    return;
  }
  if (data.action !== "subscribe" || !data.subscription || typeof data.subscription !== "object") {
    throw new PushInputError("Choose a valid notification setting.");
  }
  const subscription = data.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = pushEndpoint(subscription.endpoint);
  const p256dh = safeKey(subscription.keys?.p256dh, 65);
  const auth = safeKey(subscription.keys?.auth, 16);
  if (!endpoint || !p256dh || !auth) throw new PushInputError("This browser’s notification subscription isn’t supported.");
  await db.insert(pushSubscriptions).values({ endpoint, p256dh, auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh, auth } });
}

async function queueDueServices(today: string) {
  const eventId = sql`('service:' || ${serviceSchedules.saleId}::text || ':' || to_char(${serviceSchedules.nextDueOn}, 'YYYY-MM-DD'))`;
  const due = await db.select({ saleId: serviceSchedules.saleId, dueOn: serviceSchedules.nextDueOn })
    .from(serviceSchedules).leftJoin(alertEvents, eq(alertEvents.id, eventId))
    .where(and(lte(serviceSchedules.nextDueOn, today), isNull(alertEvents.id)))
    .orderBy(asc(serviceSchedules.nextDueOn), asc(serviceSchedules.saleId)).limit(190);
  if (due.length) await db.insert(alertEvents).values(due.map(({ saleId, dueOn }) => ({
    id: `service:${saleId}:${dueOn}`, kind: "service" as const, saleId, dueOn,
  }))).onConflictDoNothing();
}

function availableForRetry(now: Date) {
  return and(isNull(pushDeliveries.deliveredAt), lt(pushDeliveries.attempts, maxAttempts), lte(pushDeliveries.nextAttemptAt, now));
}

export async function dispatchPushNotifications(send: typeof webPush.sendNotification = webPush.sendNotification) {
  const [subscribed] = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).limit(1);
  if (!subscribed) return { sent: 0 };
  const settings = await readPushSettings();
  if (!settings) return { sent: 0 };

  const today = businessDate();
  await queueDueServices(today);
  const now = new Date();
  const candidates = await db.select({
    eventId: alertEvents.id, kind: alertEvents.kind, stockLeft: alertEvents.stockLeft, dueOn: alertEvents.dueOn,
    productName: portalProducts.name, partyName: tradeEntries.partyName,
    subscriptionId: pushSubscriptions.id, endpoint: pushSubscriptions.endpoint,
    p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth,
  }).from(alertEvents)
    .innerJoin(tradeEntries, eq(tradeEntries.id, alertEvents.saleId))
    .innerJoin(portalProducts, eq(portalProducts.id, tradeEntries.productId))
    .leftJoin(serviceSchedules, eq(serviceSchedules.saleId, alertEvents.saleId))
    .crossJoin(pushSubscriptions)
    .leftJoin(pushDeliveries, and(eq(pushDeliveries.subscriptionId, pushSubscriptions.id), eq(pushDeliveries.eventId, alertEvents.id)))
    .where(and(or(
      and(eq(alertEvents.kind, "stock"), isNull(portalProducts.archivedAt), gte(alertEvents.createdAt, new Date(now.getTime() - dayMs)), lte(pushSubscriptions.createdAt, alertEvents.createdAt)),
      and(eq(alertEvents.kind, "service"), eq(alertEvents.dueOn, serviceSchedules.nextDueOn), lte(serviceSchedules.nextDueOn, today)),
    ), or(isNull(pushDeliveries.subscriptionId), availableForRetry(now))))
    .orderBy(asc(alertEvents.kind), asc(alertEvents.createdAt), asc(alertEvents.id), asc(pushSubscriptions.id)).limit(32);

  let sent = 0;
  for (let start = 0; start < candidates.length; start += 8) {
    await Promise.allSettled(candidates.slice(start, start + 8).map(async (item) => {
      const endpoint = pushEndpoint(item.endpoint);
      if (!endpoint) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, item.subscriptionId));
        return;
      }
      const entry = { subscriptionId: item.subscriptionId, eventId: item.eventId };
      const match = and(eq(pushDeliveries.subscriptionId, item.subscriptionId), eq(pushDeliveries.eventId, item.eventId));
      const claimTime = new Date();
      const leaseEnd = new Date(claimTime.getTime() + 120_000);
      const [claimed] = await db.insert(pushDeliveries).values({ ...entry, attempts: 1, nextAttemptAt: leaseEnd })
        .onConflictDoUpdate({
          target: [pushDeliveries.subscriptionId, pushDeliveries.eventId],
          set: { attempts: sql`${pushDeliveries.attempts} + 1`, nextAttemptAt: leaseEnd },
          setWhere: availableForRetry(claimTime),
        }).returning({ attempts: pushDeliveries.attempts });
      if (!claimed) return;

      const stock = item.kind === "stock";
      const payload = JSON.stringify({
        key: item.eventId,
        title: stock ? (item.stockLeft === 1 ? "Low stock · 1 unit left" : "Out of stock") : `Service due · ${item.partyName ?? "Customer"}`,
        body: stock ? `${item.productName} — ${item.stockLeft} left in stock.` : `${item.productName} · Due ${item.dueOn ? formatDate(item.dueOn) : "now"}`,
        target: stock ? "low-stock" : "service-due",
      });
      try {
        await send({ endpoint, keys: { p256dh: item.p256dh, auth: item.auth } }, payload, {
          vapidDetails: { subject: process.env.WEB_PUSH_SUBJECT?.trim() || settings.subject, publicKey: settings.publicKey, privateKey: settings.privateKey },
          TTL: stock ? 3600 : 12 * 3600, timeout: 8000,
        });
      } catch (error) {
        const code = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        if (code === 404 || code === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, item.subscriptionId));
        } else {
          await db.update(pushDeliveries).set({ nextAttemptAt: new Date(Date.now() + (60_000 * 4 ** (claimed.attempts - 1))) }).where(match);
        }
        return;
      }
      await db.update(pushDeliveries).set({ deliveredAt: new Date() }).where(match);
      sent += 1;
    }));
  }
  return { sent };
}

const scheduler = globalThis as typeof globalThis & { vyaparPushTimer?: NodeJS.Timeout };

export function startPushScheduler() {
  if (scheduler.vyaparPushTimer) return;
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try { await dispatchPushNotifications(); }
    catch { /* The next tick retries after a DB or deployment interruption. */ }
    finally { running = false; }
  }
  scheduler.vyaparPushTimer = setInterval(() => { void tick(); }, 45_000);
  scheduler.vyaparPushTimer.unref();
  setTimeout(() => { void tick(); }, 12_000).unref();
}
