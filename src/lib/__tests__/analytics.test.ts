import { describe, expect, it } from "vitest";
import { POST as trackPost } from "@/app/api/track/route";
import {
  aggregateAnalytics,
  buildAnalyticsRange,
  classifyPath,
  getDashboardStats,
  isBotUserAgent,
  isValidVisitorId,
  normalizePeriod,
  recordPageView,
  referrerLabel,
  sanitizeCountry,
  sanitizeReferrer,
  VISITOR_COOKIE_MAX_AGE_SECONDS,
  type AggregateEventInput,
} from "../analytics";
import { createPatternComment } from "../comments";
import { getDb } from "../db";

const CHROME_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe("classification des chemins et entrées", () => {
  it("normalise les chemins publics et distingue les fiches modèles", () => {
    expect(classifyPath("/")).toEqual({ kind: "page", path: "/", patternSlug: null });
    expect(classifyPath("/atelier/?x=1#top")).toEqual({
      kind: "page",
      path: "/atelier",
      patternSlug: null,
    });
    expect(classifyPath("/modeles/Renard-Curieux/?utm=1")).toEqual({
      kind: "pattern",
      path: "/modeles/renard-curieux",
      patternSlug: "renard-curieux",
    });
    expect(classifyPath("/atelier///grille")).toEqual({
      kind: "page",
      path: "/atelier/grille",
      patternSlug: null,
    });
    expect(classifyPath("/confidentialite")).toEqual({
      kind: "page",
      path: "/confidentialite",
      patternSlug: null,
    });
  });

  it("ignore l'administration, l'API, les fichiers et les chemins douteux", () => {
    for (const path of [
      "",
      "   ",
      "https://atelier29.julienfroidefond.com/",
      "//evil.example/",
      "/admin",
      "/admin?period=30",
      "/api",
      "/api/track",
      "/_next/static/chunk.js",
      "/.well-known/security.txt",
      "/favicon.ico",
      "/robots.txt",
      "/sitemap.xml",
      "/icon.png",
      "/image.webp",
      "/style.css",
      "/modeles/../admin",
      "/modeles/./renard-curieux",
      "/\u0000test",
      "/chemin\\invalide",
      `/${"a".repeat(301)}`,
    ]) {
      expect(classifyPath(path), path).toBeNull();
    }
  });

  it("valide les identifiants de visiteurs aléatoires", () => {
    expect(isValidVisitorId("54e4f7c8-3a5e-4e2f-9a5f-2b1c7d8e9f00")).toBe(true);
    expect(isValidVisitorId("54E4F7C8-3A5E-4E2F-9A5F-2B1C7D8E9F00")).toBe(true);
    expect(isValidVisitorId("pas-un-uuid")).toBe(false);
    expect(isValidVisitorId("")).toBe(false);
    expect(isValidVisitorId(123)).toBe(false);
    expect(isValidVisitorId(null)).toBe(false);
  });

  it("détecte les robots et clients automatisés", () => {
    expect(isBotUserAgent(CHROME_USER_AGENT)).toBe(false);
    expect(isBotUserAgent("Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/130.0")).toBe(false);
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent("")).toBe(true);
    expect(isBotUserAgent("curl/8.0")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isBotUserAgent("facebookexternalhit/1.1")).toBe(true);
  });

  it("nettoie les référents et les pays", () => {
    expect(sanitizeReferrer("https://www.Google.fr/search?q=perles")).toBe("google.fr");
    expect(sanitizeReferrer("http://Example.org:8080/page")).toBe("example.org");
    expect(sanitizeReferrer("ftp://example.org/file")).toBe("");
    expect(sanitizeReferrer("javascript:alert(1)")).toBe("");
    expect(sanitizeReferrer("pas une url")).toBe("");
    expect(sanitizeReferrer(null)).toBe("");
    expect(sanitizeCountry("fr")).toBe("FR");
    expect(sanitizeCountry("  Be ")).toBe("BE");
    expect(sanitizeCountry("France")).toBe("");
    expect(sanitizeCountry(42)).toBe("");
  });

  it("associe les sources connues à un libellé lisible", () => {
    expect(referrerLabel("")).toBe("Accès direct");
    expect(referrerLabel("google.fr")).toBe("Google");
    expect(referrerLabel("www.bing.com")).toBe("Bing");
    expect(referrerLabel("bing.com")).toBe("Bing");
    expect(referrerLabel("instagram.com")).toBe("Instagram");
    expect(referrerLabel("github.com")).toBe("GitHub");
    expect(referrerLabel("blog.example.org")).toBe("blog.example.org");
  });

  it("normalise les périodes proposées", () => {
    expect(normalizePeriod(7)).toBe(7);
    expect(normalizePeriod("30")).toBe(30);
    expect(normalizePeriod("90")).toBe(90);
    expect(normalizePeriod("10")).toBe(30);
    expect(normalizePeriod(undefined)).toBe(30);
    expect(normalizePeriod(null)).toBe(30);
  });
});

describe("bornes de période", () => {
  it("construit la fenêtre courante et la fenêtre précédente en UTC", () => {
    const range = buildAnalyticsRange(7, new Date("2027-01-02T23:30:00.000Z"));
    expect(range.startDate).toBe("2026-12-27");
    expect(range.endDate).toBe("2027-01-02");
    expect(range.previousStartDate).toBe("2026-12-20");
    expect(range.previousEndDate).toBe("2026-12-26");
    expect(new Date(range.currentStartMs).toISOString()).toBe("2026-12-27T00:00:00.000Z");
    expect(new Date(range.currentEndMs).toISOString()).toBe("2027-01-03T00:00:00.000Z");
    expect(new Date(range.previousStartMs).toISOString()).toBe("2026-12-20T00:00:00.000Z");
  });
});

function event(overrides: Partial<AggregateEventInput> & { createdAt: string }): AggregateEventInput {
  return {
    kind: "page",
    path: "/",
    patternSlug: null,
    visitorId: "visitor-a",
    referrer: "",
    ...overrides,
  };
}

describe("agrégation des statistiques", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  const patterns = [
    { slug: "renard-curieux", name: "Renard curieux" },
    { slug: "papillon-bleu", name: "Papillon bleu" },
  ];

  const events: AggregateEventInput[] = [
    event({ createdAt: "2026-12-27T08:00:00.000Z", path: "/", visitorId: "a" }),
    event({
      createdAt: "2026-12-27T09:00:00.000Z",
      kind: "pattern",
      path: "/modeles/renard-curieux",
      patternSlug: "renard-curieux",
      visitorId: "a",
      referrer: "google.fr",
    }),
    event({
      createdAt: "2026-12-27T10:00:00.000Z",
      kind: "pattern",
      path: "/modeles/renard-curieux",
      patternSlug: "renard-curieux",
      visitorId: "b",
      referrer: "google.fr",
    }),
    event({
      createdAt: "2027-01-01T10:00:00.000Z",
      path: "/atelier",
      visitorId: "b",
      referrer: "google.fr",
    }),
    event({
      createdAt: "2027-01-02T09:00:00.000Z",
      kind: "page",
      path: "/mcp",
      visitorId: "c",
      referrer: "example.org",
    }),
    event({
      createdAt: "2027-01-02T10:00:00.000Z",
      path: "/confidentialite",
      visitorId: "d",
    }),
    // Période précédente.
    event({
      createdAt: "2026-12-26T10:00:00.000Z",
      kind: "pattern",
      path: "/modeles/renard-curieux",
      patternSlug: "renard-curieux",
      visitorId: "a",
    }),
    event({ createdAt: "2026-12-20T00:00:00.000Z", path: "/", visitorId: "e" }),
    // Hors fenêtres : ignorés.
    event({ createdAt: "2026-12-19T23:59:59.000Z", path: "/", visitorId: "z" }),
    event({ createdAt: "2027-01-03T00:00:00.000Z", path: "/", visitorId: "z" }),
  ];

  it("calcule KPI, série quotidienne, top modèles, espaces et provenances", () => {
    const result = aggregateAnalytics(events, patterns, 7, now);

    expect(result.period).toEqual({ days: 7, startDate: "2026-12-27", endDate: "2027-01-02" });
    expect(result.kpis).toEqual({
      pageViews: 6,
      pageViewsPrevious: 2,
      uniqueVisitors: 4,
      uniqueVisitorsPrevious: 2,
      patternViews: 2,
      patternViewsPrevious: 1,
      patternsViewed: 1,
    });

    expect(result.daily).toHaveLength(7);
    expect(result.daily[0]).toEqual({
      date: "2026-12-27",
      pageViews: 3,
      visitors: 2,
      patternViews: 2,
    });
    expect(result.daily[5]).toMatchObject({ date: "2027-01-01", pageViews: 1, visitors: 1 });
    expect(result.daily[6]).toMatchObject({ date: "2027-01-02", pageViews: 2, visitors: 2 });

    expect(result.topPatterns).toEqual([
      {
        slug: "renard-curieux",
        name: "Renard curieux",
        views: 2,
        visitors: 2,
        share: 1,
      },
    ]);

    expect(result.pageBreakdown).toEqual([
      { key: "home", label: "Accueil", views: 1, share: 1 / 6 },
      { key: "patterns", label: "Fiches modèles", views: 2, share: 2 / 6 },
      { key: "atelier", label: "Atelier", views: 1, share: 1 / 6 },
      { key: "mcp", label: "Serveur MCP", views: 1, share: 1 / 6 },
      { key: "other", label: "Autres pages", views: 1, share: 1 / 6 },
    ]);

    expect(result.referrers).toEqual([
      { source: "Google", label: "Google", views: 3, share: 3 / 6 },
      { source: "Accès direct", label: "Accès direct", views: 2, share: 2 / 6 },
      { source: "example.org", label: "example.org", views: 1, share: 1 / 6 },
    ]);
  });

  it("limite le top à six modèles et retombe sur le slug si le nom manque", () => {
    const many: AggregateEventInput[] = Array.from({ length: 8 }, (_, index) =>
      event({
        createdAt: "2027-01-02T10:00:00.000Z",
        kind: "pattern",
        path: `/modeles/modele-${index + 1}`,
        patternSlug: `modele-${index + 1}`,
        visitorId: `v-${index}`,
      }),
    );
    const result = aggregateAnalytics(many, [{ slug: "modele-8", name: "Huitième" }], 7, now);
    expect(result.topPatterns).toHaveLength(6);
    expect(result.topPatterns.every((pattern) => pattern.views === 1)).toBe(true);
    expect(result.topPatterns.some((pattern) => pattern.name === "Huitième")).toBe(true);
    expect(result.topPatterns.some((pattern) => pattern.name === "modele-1")).toBe(true);
  });

  it("renvoie des séries vides cohérentes sans événement", () => {
    const result = aggregateAnalytics([], [], 30, now);
    expect(result.kpis.pageViews).toBe(0);
    expect(result.daily).toHaveLength(30);
    expect(result.topPatterns).toEqual([]);
    expect(result.pageBreakdown).toEqual([]);
    expect(result.referrers).toEqual([]);
  });
});

describe("collecte et tableau de bord", () => {
  const fakeNow = new Date("2030-06-15T12:00:00.000Z");

  it("enregistre les pages vues et ignore robots, chemins et visiteurs invalides", async () => {
    const validId = "54e4f7c8-3a5e-4e2f-9a5f-2b1c7d8e9f00";

    expect(
      await recordPageView({
        path: "/",
        visitorId: validId,
        userAgent: "Googlebot/2.1",
        now: new Date("2030-06-15T08:00:00.000Z"),
      }),
    ).toBeNull();
    expect(
      await recordPageView({
        path: "/admin",
        visitorId: validId,
        userAgent: CHROME_USER_AGENT,
        now: new Date("2030-06-15T08:00:00.000Z"),
      }),
    ).toBeNull();
    expect(
      await recordPageView({
        path: "/",
        visitorId: "invalide",
        userAgent: CHROME_USER_AGENT,
        now: new Date("2030-06-15T08:00:00.000Z"),
      }),
    ).toBeNull();

    const before = await getDashboardStats({ days: 7, now: fakeNow });
    expect(before.kpis.pageViews).toBe(0);

    const first = await recordPageView({
      path: "/",
      visitorId: validId,
      referrer: "https://www.google.fr/search?q=perles",
      country: "fr",
      userAgent: CHROME_USER_AGENT,
      now: new Date("2030-06-15T08:00:00.000Z"),
    });
    expect(first).toEqual({ kind: "page", path: "/", patternSlug: null });

    await recordPageView({
      path: "/modeles/renard-curieux?utm_source=test",
      visitorId: validId,
      referrer: "https://www.google.fr/search?q=perles",
      userAgent: CHROME_USER_AGENT,
      now: new Date("2030-06-15T09:00:00.000Z"),
    });
    await recordPageView({
      path: "/modeles/renard-curieux",
      visitorId: "6c6f3f1e-2b4d-4a3c-8e9f-1a2b3c4d5e6f",
      referrer: "",
      userAgent: CHROME_USER_AGENT,
      now: new Date("2030-06-14T10:00:00.000Z"),
    });

    const stats = await getDashboardStats({ days: 7, now: fakeNow });
    expect(stats.kpis.pageViews).toBe(3);
    expect(stats.kpis.uniqueVisitors).toBe(2);
    expect(stats.kpis.patternViews).toBe(2);
    expect(stats.kpis.patternsViewed).toBe(1);
    expect(stats.topPatterns[0]).toMatchObject({
      slug: "renard-curieux",
      name: "Renard curieux",
      views: 2,
      visitors: 2,
      share: 1,
    });
    expect(stats.pageBreakdown.find((item) => item.key === "home")?.views).toBe(1);
    expect(stats.pageBreakdown.find((item) => item.key === "patterns")?.views).toBe(2);
    expect(stats.referrers.find((item) => item.label === "Google")?.views).toBe(2);
    expect(stats.referrers.find((item) => item.label === "Accès direct")?.views).toBe(1);
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily[5]).toMatchObject({ date: "2030-06-14", pageViews: 1, visitors: 1 });
    expect(stats.daily[6]).toMatchObject({ date: "2030-06-15", pageViews: 2, visitors: 1, patternViews: 1 });
    expect(stats.allTime.pageViews).toBeGreaterThanOrEqual(3);
    expect(stats.storage.database).toBe("local");
    expect(stats.limits).toEqual({
      maxPatterns: 500,
      maxComments: 10_000,
      maxPhotos: 5_000,
      maxUploadBytes: 268_435_456,
    });

    // Un pays fourni par le proxy est conservé, sans IP ni user-agent.
    const db = await getDb();
    const stored = await db.execute({
      sql: "SELECT kind, path, pattern_slug, visitor_id, referrer, country FROM analytics_events WHERE visitor_id = ? ORDER BY id ASC",
      args: [validId],
    });
    expect(stored.rows).toHaveLength(2);
    expect(stored.rows[0]).toMatchObject({
      kind: "page",
      path: "/",
      pattern_slug: null,
      visitor_id: validId,
      referrer: "google.fr",
      country: "FR",
    });
    expect(stored.rows[1]).toMatchObject({
      kind: "pattern",
      path: "/modeles/renard-curieux",
      pattern_slug: "renard-curieux",
      visitor_id: validId,
    });
    const columns = await db.execute("PRAGMA table_info(analytics_events)");
    const columnNames = columns.rows.map((row) => String(row.name));
    expect(columnNames).not.toContain("ip");
    expect(columnNames).not.toContain("user_agent");
  });

  it("remonte les réalisations et le catalogue dans le tableau de bord", async () => {
    const realNow = new Date();
    const before = await getDashboardStats({ days: 7, now: realNow });
    const comment = await createPatternComment("renard-curieux", {
      author: "Camille",
      message: "Très réussi !",
      photos: [{ data: PNG_BYTES }],
    });
    const after = await getDashboardStats({ days: 7, now: realNow });

    expect(after.catalogue.totalPatterns).toBe(before.catalogue.totalPatterns);
    expect(after.catalogue.totalComments).toBe(before.catalogue.totalComments + 1);
    expect(after.catalogue.commentsInPeriod).toBe(before.catalogue.commentsInPeriod + 1);
    expect(after.catalogue.totalPhotos).toBe(before.catalogue.totalPhotos + 1);
    expect(after.catalogue.photoBytes).toBeGreaterThanOrEqual(before.catalogue.photoBytes + PNG_BYTES.byteLength);
    expect(after.catalogue.recentComments[0]).toMatchObject({
      id: comment.id,
      patternSlug: "renard-curieux",
      patternName: "Renard curieux",
      author: "Camille",
      message: "Très réussi !",
      photoCount: 1,
    });
    expect(after.catalogue.recentPatterns).toHaveLength(5);
    expect(after.catalogue.recentPatterns[0]).toMatchObject({
      slug: expect.any(String),
      name: expect.any(String),
      width: expect.any(Number),
      height: expect.any(Number),
      beads: expect.any(Number),
      updatedAt: expect.any(String),
      views: expect.any(Number),
    });
  });
});

describe("POST /api/track", () => {
  it("enregistre une page vue, pose un cookie visiteur httpOnly et réutilise le cookie", async () => {
    const db = await getDb();
    const countEvents = async () => {
      const result = await db.execute("SELECT COUNT(*) AS total FROM analytics_events");
      return Number(result.rows[0]?.total ?? 0);
    };

    const first = await trackPost(
      new Request("http://localhost/api/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": CHROME_USER_AGENT,
          "cf-ipcountry": "be",
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify({
          path: "/modeles/papillon-bleu?x=1",
          referrer: "https://www.instagram.com/p/123",
        }),
      }),
    );
    expect(first.status).toBe(204);
    const setCookie = first.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    expect(setCookie).toContain("atelier29_vid=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain(`Max-Age=${VISITOR_COOKIE_MAX_AGE_SECONDS}`);
    const visitorId = /atelier29_vid=([^;]+)/.exec(setCookie ?? "")?.[1] ?? "";
    expect(isValidVisitorId(visitorId)).toBe(true);

    const latest = await db.execute(
      "SELECT kind, path, pattern_slug, visitor_id, referrer, country FROM analytics_events ORDER BY id DESC LIMIT 1",
    );
    expect(latest.rows[0]).toMatchObject({
      kind: "pattern",
      path: "/modeles/papillon-bleu",
      pattern_slug: "papillon-bleu",
      visitor_id: visitorId,
      referrer: "instagram.com",
      country: "BE",
    });

    const countAfterFirst = await countEvents();
    const second = await trackPost(
      new Request("http://localhost/api/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": CHROME_USER_AGENT,
          cookie: `atelier29_vid=${visitorId}`,
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify({ path: "/", referrer: "" }),
      }),
    );
    expect(second.status).toBe(204);
    expect(second.headers.get("set-cookie")).toBeNull();
    expect(await countEvents()).toBe(countAfterFirst + 1);
    const last = await db.execute(
      "SELECT kind, path, visitor_id FROM analytics_events ORDER BY id DESC LIMIT 1",
    );
    expect(last.rows[0]).toMatchObject({ kind: "page", path: "/", visitor_id: visitorId });
  });

  it("ignore les robots, les chemins exclus et les corps trop volumineux", async () => {
    const db = await getDb();
    const count = async () => Number((await db.execute("SELECT COUNT(*) AS total FROM analytics_events")).rows[0]?.total ?? 0);
    const before = await count();

    const bot = await trackPost(
      new Request("http://localhost/api/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)",
          "x-forwarded-for": "203.0.113.51",
        },
        body: JSON.stringify({ path: "/" }),
      }),
    );
    expect(bot.status).toBe(204);

    const excluded = await trackPost(
      new Request("http://localhost/api/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": CHROME_USER_AGENT,
          "x-forwarded-for": "203.0.113.51",
        },
        body: JSON.stringify({ path: "/admin?period=30" }),
      }),
    );
    expect(excluded.status).toBe(204);

    expect(await count()).toBe(before);

    const oversized = await trackPost(
      new Request("http://localhost/api/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": CHROME_USER_AGENT,
          "x-forwarded-for": "203.0.113.52",
        },
        body: JSON.stringify({ path: `/${"a".repeat(3000)}` }),
      }),
    );
    expect(oversized.status).toBe(413);
    expect(await count()).toBe(before);
  });
});
