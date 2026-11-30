import { NextResponse } from "next/server";
import {
  createPortalSession,
  matchesPasscode,
  portalRequiresPasscode,
  SESSION_AGE,
  SESSION_COOKIE,
} from "@/lib/portal-access";

const attempts = new Map<string, { count: number; until: number }>();
const windowMs = 5 * 60 * 1000;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Open the portal to sign in." }, 403);
  if (!portalRequiresPasscode()) return json({ ok: true });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") || Number(request.headers.get("content-length")) > 4096) {
    return json({ error: "Enter the workspace passcode." }, 400);
  }

  const now = Date.now();
  const visitor = (request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local").slice(0, 100);
  const previous = attempts.get(visitor);
  if (previous && previous.until > now && previous.count >= 12) {
    const response = json({ error: "Too many attempts. Wait a few minutes before trying again." }, 429);
    response.headers.set("Retry-After", String(Math.ceil((previous.until - now) / 1000)));
    return response;
  }

  const data = await request.json().catch(() => null);
  if (!matchesPasscode(data?.passcode)) {
    if (attempts.size >= 1024) {
      for (const [key, attempt] of attempts) if (attempt.until <= now) attempts.delete(key);
      const oldest = attempts.keys().next().value;
      if (attempts.size >= 1024 && oldest) attempts.delete(oldest);
    }
    const current = attempts.get(visitor);
    attempts.set(visitor, current && current.until > now
      ? { count: current.count + 1, until: current.until }
      : { count: 1, until: now + windowMs });
    return json({ error: "That passcode doesn’t match. Please try again." }, 401);
  }

  attempts.delete(visitor);
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const response = json({ ok: true });
  response.cookies.set(SESSION_COOKIE, createPortalSession(), {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_AGE,
  });
  return response;
}

export async function DELETE(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Open the portal to sign out." }, 403);
  const response = json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax" });
  return response;
}
