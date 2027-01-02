import { createHash, createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { safeTokenEquals } from "./security";

/**
 * Authentification de l'administration.
 *
 * Un seul mot de passe est nécessaire : `ATELIER29_ADMIN_PASSWORD`.
 * Sans cette variable, l'administration reste fermée (fail-closed) et la page
 * de connexion explique simplement la configuration manquante.
 *
 * La session est un cookie httpOnly signé (HMAC-SHA256) qui ne contient qu'une
 * date d'expiration : aucun secret n'est stocké côté navigateur.
 */

export const ADMIN_SESSION_COOKIE = "atelier29_admin";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const MAX_ADMIN_PASSWORD_LENGTH = 256;

const SESSION_VERSION = "v1";
const SESSION_TOKEN_PATTERN = /^v1\.(\d{1,12})\.([A-Za-z0-9_-]{40,64})$/;

/** Mot de passe configuré (chaîne vide = non configuré). */
export function getAdminPassword(): string | null {
  const raw = process.env.ATELIER29_ADMIN_PASSWORD;
  return raw && raw.length > 0 ? raw : null;
}

export function isAdminConfigured(): boolean {
  return getAdminPassword() !== null;
}

/**
 * Clé de signature des sessions : `ATELIER29_SESSION_SECRET` si fourni, sinon
 * une clé dérivée du mot de passe (changer le mot de passe invalide donc les
 * sessions en cours, ce qui est le comportement attendu).
 */
export function resolveAdminSessionSecret(
  password: string,
  configuredSecret: string | undefined = process.env.ATELIER29_SESSION_SECRET,
): string {
  const trimmed = configuredSecret?.trim();
  if (trimmed) return trimmed;
  return createHash("sha256").update(`atelier29-admin-session:${password}`).digest("hex");
}

export function verifyAdminPassword(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return safeTokenEquals(provided, expected);
}

function signSessionPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createAdminSessionToken(
  secret: string,
  options: { nowMs?: number; ttlSeconds?: number } = {},
): string {
  const nowMs = options.nowMs ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? ADMIN_SESSION_TTL_SECONDS;
  const expiresAt = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${SESSION_VERSION}.${expiresAt}`;
  return `${payload}.${signSessionPayload(payload, secret)}`;
}

export function verifyAdminSessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (!token) return false;
  const match = SESSION_TOKEN_PATTERN.exec(token);
  if (!match) return false;
  const [, expiresRaw, signature] = match;
  const expiresAt = Number(expiresRaw);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= nowSeconds) return false;
  // Garde-fou : un jeton valide ne peut pas dépasser la durée de vie prévue.
  if (expiresAt > nowSeconds + ADMIN_SESSION_TTL_SECONDS + 60) return false;
  const expected = signSessionPayload(`${SESSION_VERSION}.${expiresRaw}`, secret);
  return safeTokenEquals(signature, expected);
}

export function readAdminSessionSecret(): string | null {
  const password = getAdminPassword();
  if (!password) return null;
  return resolveAdminSessionSecret(password);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const secret = readAdminSessionSecret();
  if (!secret) return false;
  const cookieStore = await cookies();
  return verifyAdminSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value, secret);
}

export async function setAdminSessionCookie(): Promise<void> {
  const secret = readAdminSessionSecret();
  if (!secret) throw new Error("Administration non configurée.");
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, createAdminSessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
