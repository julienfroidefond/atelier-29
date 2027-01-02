import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieHolder = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  options: new Map<string, Record<string, unknown>>(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieHolder.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      if (value) {
        cookieHolder.jar.set(name, value);
        if (options) cookieHolder.options.set(name, options);
      } else {
        cookieHolder.jar.delete(name);
        if (options) cookieHolder.options.set(name, options);
      }
    },
  }),
}));

import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  MAX_ADMIN_PASSWORD_LENGTH,
  clearAdminSessionCookie,
  createAdminSessionToken,
  getAdminPassword,
  isAdminAuthenticated,
  isAdminConfigured,
  resolveAdminSessionSecret,
  setAdminSessionCookie,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from "../admin-auth";

const originalEnv = { ...process.env };

beforeEach(() => {
  cookieHolder.jar.clear();
  cookieHolder.options.clear();
  process.env.ATELIER29_ADMIN_PASSWORD = "mot-de-passe-de-test";
  delete process.env.ATELIER29_SESSION_SECRET;
});

afterEach(() => {
  process.env = { ...originalEnv };
  vi.useRealTimers();
});

describe("configuration de l'administration", () => {
  it("est fail-closed sans ATELIER29_ADMIN_PASSWORD", () => {
    delete process.env.ATELIER29_ADMIN_PASSWORD;
    expect(getAdminPassword()).toBeNull();
    expect(isAdminConfigured()).toBe(false);
  });

  it("lit le mot de passe configuré", () => {
    expect(getAdminPassword()).toBe("mot-de-passe-de-test");
    expect(isAdminConfigured()).toBe(true);
    expect(MAX_ADMIN_PASSWORD_LENGTH).toBe(256);
  });

  it("dérive la clé de session du mot de passe par défaut", () => {
    const derived = resolveAdminSessionSecret("secret", undefined);
    expect(derived).toHaveLength(64);
    expect(derived).toBe(resolveAdminSessionSecret("secret", ""));
    expect(derived).not.toBe(resolveAdminSessionSecret("autre", undefined));
    expect(resolveAdminSessionSecret("secret", "cle-explicite")).toBe("cle-explicite");
  });

  it("compare les mots de passe à temps constant", () => {
    expect(verifyAdminPassword("secret", "secret")).toBe(true);
    expect(verifyAdminPassword("secret", "secrex")).toBe(false);
    expect(verifyAdminPassword("", "secret")).toBe(false);
    expect(verifyAdminPassword("secret", "")).toBe(false);
  });
});

describe("jetons de session signés", () => {
  const secret = "cle-de-test-session";

  it("crée un jeton vérifiable et refuse les altérations", () => {
    const now = Date.UTC(2027, 0, 2, 12, 0, 0);
    const token = createAdminSessionToken(secret, { nowMs: now });
    expect(token).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(verifyAdminSessionToken(token, secret, now)).toBe(true);
    expect(verifyAdminSessionToken(token, "autre-cle", now)).toBe(false);
    expect(verifyAdminSessionToken(`${token}x`, secret, now)).toBe(false);
    expect(verifyAdminSessionToken(token.replace("v1.", "v2."), secret, now)).toBe(false);
    expect(verifyAdminSessionToken("", secret, now)).toBe(false);
    expect(verifyAdminSessionToken(undefined, secret, now)).toBe(false);
  });

  it("refuse un jeton expiré et un jeton trop lointain", () => {
    const now = Date.UTC(2027, 0, 2, 12, 0, 0);
    const token = createAdminSessionToken(secret, { nowMs: now, ttlSeconds: 60 });
    expect(verifyAdminSessionToken(token, secret, now + 59_000)).toBe(true);
    expect(verifyAdminSessionToken(token, secret, now + 61_000)).toBe(false);

    const farToken = createAdminSessionToken(secret, {
      nowMs: now,
      ttlSeconds: ADMIN_SESSION_TTL_SECONDS * 2,
    });
    expect(verifyAdminSessionToken(farToken, secret, now)).toBe(false);
  });
});

describe("cookie de session et authentification", () => {
  it("pose un cookie httpOnly signé puis l'efface", async () => {
    expect(await isAdminAuthenticated()).toBe(false);

    await setAdminSessionCookie();
    const token = cookieHolder.jar.get(ADMIN_SESSION_COOKIE);
    expect(token).toBeTruthy();
    expect(cookieHolder.options.get(ADMIN_SESSION_COOKIE)).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
    expect(await isAdminAuthenticated()).toBe(true);

    await clearAdminSessionCookie();
    expect(cookieHolder.jar.has(ADMIN_SESSION_COOKIE)).toBe(false);
    expect(cookieHolder.options.get(ADMIN_SESSION_COOKIE)).toMatchObject({ maxAge: 0 });
    expect(await isAdminAuthenticated()).toBe(false);
  });

  it("invalide la session lorsque le mot de passe change", async () => {
    await setAdminSessionCookie();
    expect(await isAdminAuthenticated()).toBe(true);
    process.env.ATELIER29_ADMIN_PASSWORD = "nouveau-mot-de-passe";
    expect(await isAdminAuthenticated()).toBe(false);
  });

  it("refuse l'accès sans mot de passe configuré", async () => {
    await setAdminSessionCookie().catch(() => {});
    delete process.env.ATELIER29_ADMIN_PASSWORD;
    expect(await isAdminAuthenticated()).toBe(false);
    await expect(setAdminSessionCookie()).rejects.toThrow("Administration non configurée");
  });

  it("accepte un secret de session explicite", async () => {
    process.env.ATELIER29_SESSION_SECRET = "secret-explicite";
    await setAdminSessionCookie();
    const token = cookieHolder.jar.get(ADMIN_SESSION_COOKIE)!;
    expect(verifyAdminSessionToken(token, "secret-explicite")).toBe(true);
    await clearAdminSessionCookie();
    // Changer le mot de passe ne coupe pas les sessions si un secret explicite est fourni.
    process.env.ATELIER29_ADMIN_PASSWORD = "autre-mot-de-passe";
    cookieHolder.jar.set(ADMIN_SESSION_COOKIE, token);
    expect(await isAdminAuthenticated()).toBe(true);
  });
});
