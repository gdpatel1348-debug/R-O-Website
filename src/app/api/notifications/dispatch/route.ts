import { createHash, timingSafeEqual } from "node:crypto";
import { dispatchPushNotifications } from "@/lib/push-notifications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function digest(input: string) {
  return createHash("sha256").update(input).digest();
}

async function dispatch(request: Request) {
  const secret = process.env.NOTIFICATION_CRON_SECRET?.trim();
  const auth = request.headers.get("authorization") || "";
  const headers = { "Cache-Control": "no-store" };
  if (!secret) return Response.json({ error: "Not found" }, { status: 404, headers });
  if (!timingSafeEqual(digest(auth), digest(`Bearer ${secret}`))) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    return Response.json(await dispatchPushNotifications(), { headers });
  } catch {
    return Response.json({ error: "Notification dispatch is unavailable" }, { status: 503, headers });
  }
}

export const POST = dispatch;
export const GET = dispatch;
