import { randomUUID } from "node:crypto";
import {
  isValidVisitorId,
  recordPageView,
  VISITOR_COOKIE_MAX_AGE_SECONDS,
  VISITOR_COOKIE_NAME,
} from "@/lib/analytics";
import { isAppError } from "@/lib/errors";
import { readJsonBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/security";

const TRACK_RATE_LIMIT = {
  bucket: "analytics-track",
  perIp: { limit: 120, windowMs: 60_000 },
  global: { limit: 2_000, windowMs: 60_000 },
};

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim() || null;
    }
  }
  return null;
}

function buildVisitorCookie(value: string): string {
  const parts = [
    `${VISITOR_COOKIE_NAME}=${value}`,
    "Path=/",
    `Max-Age=${VISITOR_COOKIE_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

/**
 * POST /api/track
 * Corps : { path: string, referrer?: string }
 *
 * Enregistre une page vue et attribue au visiteur un identifiant aléatoire
 * (cookie httpOnly). Répond toujours très vite ; l'échec du suivi ne doit
 * jamais gêner la navigation.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, TRACK_RATE_LIMIT);
    const payload = await readJsonBody(request, 2048);
    const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const path = typeof record.path === "string" ? record.path : "";
    const referrer = typeof record.referrer === "string" ? record.referrer : "";

    const existingVisitor = readCookie(request, VISITOR_COOKIE_NAME);
    let visitorId: string;
    let setCookie: string | null = null;
    if (isValidVisitorId(existingVisitor)) {
      visitorId = existingVisitor;
    } else {
      visitorId = randomUUID();
      setCookie = buildVisitorCookie(visitorId);
    }

    const country =
      request.headers.get("cf-ipcountry") ??
      request.headers.get("x-vercel-ip-country") ??
      request.headers.get("x-country-code") ??
      "";

    await recordPageView({
      path,
      visitorId,
      referrer,
      country,
      userAgent: request.headers.get("user-agent"),
    });

    const headers = new Headers({ "Cache-Control": "no-store" });
    if (setCookie) headers.set("Set-Cookie", setCookie);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    if (isAppError(error)) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[atelier-29:track]", error);
    return new Response(null, { status: 204 });
  }
}
