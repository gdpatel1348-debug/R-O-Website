import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "vyapardesk_session";
export const SESSION_AGE = 60 * 60 * 24 * 7;

function configuredPasscode() {
  return process.env.PORTAL_PASSCODE?.trim() || "";
}

export function portalRequiresPasscode() {
  return Boolean(configuredPasscode());
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function matchesPasscode(value: unknown) {
  const expected = configuredPasscode();
  return Boolean(expected) && typeof value === "string" && value.length <= 512 && timingSafeEqual(digest(value), digest(expected));
}

function signSession(expiration: string, passcode: string) {
  return createHmac("sha256", passcode).update(`vyapardesk:session:v1:${expiration}`).digest("base64url");
}

export function createPortalSession() {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_AGE);
  return `${expires}.${signSession(expires, configuredPasscode())}`;
}

export async function canAccessPortal() {
  const passcode = configuredPasscode();
  if (!passcode) return true;
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value || !/^\d{10,12}\.[a-zA-Z0-9_-]{43}$/.test(value)) return false;
  const [expiration, signature] = value.split(".");
  const seconds = Number(expiration) - Math.floor(Date.now() / 1000);
  return seconds > 0 && seconds <= SESSION_AGE && timingSafeEqual(digest(signature), digest(signSession(expiration, passcode)));
}
