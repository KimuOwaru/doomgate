// Server-only session helpers (custom auth: username/password).
// Stores a signed cookie with the profile id.
import { getCookie, setCookie, deleteCookie } from "@tanstack/react-start/server";
import crypto from "crypto";

const COOKIE_NAME = "anything_session";
const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || "fallback-dev-secret-change-me";

function sign(value: string) {
  const sig = crypto.createHmac("sha256", SECRET).update(value).digest("hex").slice(0, 32);
  return `${value}.${sig}`;
}
function verify(signed: string | undefined): string | null {
  if (!signed) return null;
  const idx = signed.lastIndexOf(".");
  if (idx < 0) return null;
  const value = signed.slice(0, idx);
  const sig = signed.slice(idx + 1);
  const expected = crypto.createHmac("sha256", SECRET).update(value).digest("hex").slice(0, 32);
  try {
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  return value;
}

export function setSessionCookie(userId: string) {
  setCookie(COOKIE_NAME, sign(userId), {
    httpOnly: true,
    sameSite: "none",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: true,
  });
}
export function clearSessionCookie() {
  deleteCookie(COOKIE_NAME, { path: "/" });
}
export function getSessionUserId(): string | null {
  return verify(getCookie(COOKIE_NAME));
}
