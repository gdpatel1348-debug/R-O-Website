import { canAccessPortal } from "@/lib/portal-access";
import { changePushSubscription, getPushPublicKey, PushInputError } from "@/lib/push-notifications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  if (!(await canAccessPortal())) return json({ error: "Unlock this workspace to continue." }, 401);
  try {
    const publicKey = await getPushPublicKey(new URL(request.url).origin);
    return json({ publicKey });
  } catch {
    return json({ error: "Device notifications are unavailable. Please try again." }, 503);
  }
}

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Open the portal to change notifications." }, 403);
  if (!(await canAccessPortal())) return json({ error: "Unlock this workspace to continue." }, 401);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") || Number(request.headers.get("content-length")) > 8192) {
    return json({ error: "Choose a valid notification setting." }, 400);
  }
  try {
    await changePushSubscription(await request.json().catch(() => null));
    return json({ ok: true });
  } catch (error) {
    if (error instanceof PushInputError) return json({ error: error.message }, 400);
    return json({ error: "Unable to update device notifications. Try again." }, 503);
  }
}
