import {
  DEFAULT_MAX_COMMENTS,
  DEFAULT_MAX_PHOTOS,
  DEFAULT_MAX_UPLOAD_BYTES,
} from "./comments";
import { getDb, resolveDatabaseConfig } from "./db";
import { DEFAULT_MAX_PATTERNS, listPatterns } from "./repository";
import { envPositiveInt } from "./security";

/**
 * Statistiques de fréquentation du site.
 *
 * Les pages publiques envoient un événement léger à `POST /api/track`
 * (voir `PageTracker`). On n'enregistre qu'un identifiant de visiteur
 * aléatoire stocké dans un cookie httpOnly, le chemin, l'hôte référent et
 * éventuellement le pays fourni par le proxy : pas d'IP ni de user-agent en
 * base. Les événements sont conservés un an maximum.
 */

export const VISITOR_COOKIE_NAME = "atelier29_vid";
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
export const ANALYTICS_RETENTION_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;
const IGNORED_EXACT_PATHS = new Set([
  "/favicon.ico",
  "/icon.svg",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/opengraph-image",
  "/twitter-image",
]);
const IGNORED_PREFIXES = ["/admin", "/api", "/_next", "/.well-known"];
const STATIC_FILE_PATTERN =
  /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|map|txt|xml|json|html?|woff2?|ttf)$/i;
const VISITOR_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BOT_USER_AGENT_PATTERN =
  /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|embedly|whatsapp|telegrambot|semrush|ahrefs|mj12|petalbot|yandex|applebot|googlebot|bingbot|duckduckbot|baiduspider|twitterbot|linkedinbot|pinterest|lighthouse|uptime|pingdom|curl\/|wget\//i;

export type AnalyticsKind = "page" | "pattern";

export interface ClassifiedPath {
  kind: AnalyticsKind;
  path: string;
  patternSlug: string | null;
}

/**
 * Normalise un chemin et décide s'il mérite d'être compté.
 * Retourne null pour l'administration, l'API, les fichiers statiques, etc.
 */
export function classifyPath(rawPath: string): ClassifiedPath | null {
  if (typeof rawPath !== "string") return null;
  let path = rawPath.trim();
  if (!path) return null;
  const cutIndex = path.search(/[?#]/);
  if (cutIndex >= 0) path = path.slice(0, cutIndex);
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  if (path.length > 300 || /[\u0000-\u001f\u007f\\]/.test(path)) return null;
  path = path.replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (!path) return null;
  if (path.split("/").some((segment) => segment === "." || segment === "..")) return null;
  if (IGNORED_EXACT_PATHS.has(path)) return null;
  if (IGNORED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return null;
  }
  if (STATIC_FILE_PATTERN.test(path)) return null;

  const patternMatch = /^\/modeles\/([^/]+)$/.exec(path);
  if (patternMatch) {
    const slug = patternMatch[1].toLowerCase();
    if (/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) {
      return { kind: "pattern", path: `/modeles/${slug}`, patternSlug: slug };
    }
  }
  return { kind: "page", path, patternSlug: null };
}

export function isValidVisitorId(value: unknown): value is string {
  return typeof value === "string" && VISITOR_ID_PATTERN.test(value);
}

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  const trimmed = userAgent.trim();
  if (trimmed.length < 10) return true;
  return BOT_USER_AGENT_PATTERN.test(trimmed);
}

/** Ne garde que le nom d'hôte (sans www) d'un référent http(s). */
export function sanitizeReferrer(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.hostname.toLowerCase().replace(/^www\./, "").slice(0, 120);
  } catch {
    return "";
  }
}

export function sanitizeCountry(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const value = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(value) ? value : "";
}

export function referrerLabel(host: string): string {
  if (!host) return "Accès direct";
  const knownSources: Array<[RegExp, string]> = [
    [/(^|\.)google\./, "Google"],
    [/(^|\.)bing\.com$/, "Bing"],
    [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
    [/(^|\.)facebook\.com$/, "Facebook"],
    [/(^|\.)instagram\.com$/, "Instagram"],
    [/(^|\.)pinterest\./, "Pinterest"],
    [/(^|\.)tiktok\.com$/, "TikTok"],
    [/(^|\.)reddit\.com$/, "Reddit"],
    [/(^|\.)github\.com$/, "GitHub"],
    [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "ChatGPT"],
    [/(^|\.)youtube\.com$/, "YouTube"],
  ];
  for (const [pattern, label] of knownSources) {
    if (pattern.test(host)) return label;
  }
  return host;
}

export interface RecordPageViewInput {
  path: string;
  visitorId: string;
  referrer?: unknown;
  country?: unknown;
  /** undefined = non vérifié (tests), null/chaîne = vérifié. */
  userAgent?: string | null;
  now?: Date;
}

/** Enregistre une page vue ; retourne null si l'événement est ignoré. */
export async function recordPageView(input: RecordPageViewInput): Promise<ClassifiedPath | null> {
  if (input.userAgent !== undefined && isBotUserAgent(input.userAgent)) return null;
  const classified = classifyPath(input.path);
  if (!classified) return null;
  if (!isValidVisitorId(input.visitorId)) return null;

  const now = input.now ?? new Date();
  const createdAt = now.toISOString();
  const referrer = sanitizeReferrer(input.referrer);
  const country = sanitizeCountry(input.country);
  const db = await getDb();

  await db.execute({
    sql: `INSERT INTO analytics_events (kind, path, pattern_slug, visitor_id, referrer, country, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [classified.kind, classified.path, classified.patternSlug, input.visitorId, referrer, country, createdAt],
  });

  // Nettoyage opportuniste de la rétention (1 % des écritures).
  if (Math.random() < 0.01) {
    const cutoff = new Date(now.getTime() - ANALYTICS_RETENTION_DAYS * DAY_MS).toISOString();
    await db
      .execute({ sql: "DELETE FROM analytics_events WHERE created_at < ?", args: [cutoff] })
      .catch(() => {});
  }

  return classified;
}

/* -------------------------------------------------------------------------- */
/*  Agrégation (pure, testable)                                               */
/* -------------------------------------------------------------------------- */

export interface DailyAnalyticsPoint {
  date: string;
  pageViews: number;
  visitors: number;
  patternViews: number;
}

export interface TopPatternAnalytics {
  slug: string;
  name: string;
  views: number;
  visitors: number;
  share: number;
}

export type PageCategoryKey = "home" | "patterns" | "atelier" | "mcp" | "other";

export interface PageBreakdownAnalytics {
  key: PageCategoryKey;
  label: string;
  views: number;
  share: number;
}

export interface ReferrerAnalytics {
  source: string;
  label: string;
  views: number;
  share: number;
}

export interface AggregateEventInput {
  kind: string;
  path: string;
  patternSlug: string | null;
  visitorId: string;
  referrer: string;
  createdAt: string;
}

export interface PatternLookup {
  slug: string;
  name: string;
}

export interface AnalyticsRange {
  days: number;
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
  currentStartMs: number;
  currentEndMs: number;
  previousStartMs: number;
}

export interface AnalyticsAggregate {
  period: { days: number; startDate: string; endDate: string };
  kpis: {
    pageViews: number;
    pageViewsPrevious: number;
    uniqueVisitors: number;
    uniqueVisitorsPrevious: number;
    patternViews: number;
    patternViewsPrevious: number;
    patternsViewed: number;
  };
  daily: DailyAnalyticsPoint[];
  topPatterns: TopPatternAnalytics[];
  pageBreakdown: PageBreakdownAnalytics[];
  referrers: ReferrerAnalytics[];
}

const PAGE_CATEGORY_LABELS: Record<PageCategoryKey, string> = {
  home: "Accueil",
  patterns: "Fiches modèles",
  atelier: "Atelier",
  mcp: "Serveur MCP",
  other: "Autres pages",
};
const PAGE_CATEGORY_ORDER: PageCategoryKey[] = ["home", "patterns", "atelier", "mcp", "other"];

export function normalizePeriod(raw: unknown): 7 | 30 | 90 {
  const value = typeof raw === "number" ? raw : Number(raw);
  if (value === 7 || value === 30 || value === 90) return value;
  return 30;
}

function dateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function buildAnalyticsRange(days: number, now: Date): AnalyticsRange {
  const safeDays = normalizePeriod(days);
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const currentStartMs = todayStart - (safeDays - 1) * DAY_MS;
  const currentEndMs = todayStart + DAY_MS;
  const previousStartMs = currentStartMs - safeDays * DAY_MS;
  return {
    days: safeDays,
    startDate: dateKey(currentStartMs),
    endDate: dateKey(currentEndMs - DAY_MS),
    previousStartDate: dateKey(previousStartMs),
    previousEndDate: dateKey(currentStartMs - DAY_MS),
    currentStartMs,
    currentEndMs,
    previousStartMs,
  };
}

function pageCategory(event: AggregateEventInput): PageCategoryKey {
  if (event.kind === "pattern" || event.patternSlug) return "patterns";
  if (event.path === "/") return "home";
  if (event.path === "/atelier" || event.path.startsWith("/atelier/")) return "atelier";
  if (event.path === "/mcp") return "mcp";
  return "other";
}

export function aggregateAnalytics(
  events: AggregateEventInput[],
  patterns: PatternLookup[],
  days: number,
  now: Date,
): AnalyticsAggregate {
  const range = buildAnalyticsRange(days, now);
  const patternNames = new Map(patterns.map((pattern) => [pattern.slug, pattern.name]));

  const dailyBuckets = new Map<
    string,
    { pageViews: number; patternViews: number; visitors: Set<string> }
  >();
  for (let offset = 0; offset < range.days; offset += 1) {
    dailyBuckets.set(dateKey(range.currentStartMs + offset * DAY_MS), {
      pageViews: 0,
      patternViews: 0,
      visitors: new Set(),
    });
  }

  const currentVisitors = new Set<string>();
  const previousVisitors = new Set<string>();
  const patternsViewed = new Set<string>();
  const patternStats = new Map<string, { views: number; visitors: Set<string> }>();
  const categoryCounts = new Map<PageCategoryKey, number>();
  const referrerCounts = new Map<string, number>();

  let pageViews = 0;
  let patternViews = 0;
  let pageViewsPrevious = 0;
  let patternViewsPrevious = 0;

  for (const event of events) {
    const timestamp = Date.parse(event.createdAt);
    if (!Number.isFinite(timestamp)) continue;
    const isCurrent = timestamp >= range.currentStartMs && timestamp < range.currentEndMs;
    const isPrevious = timestamp >= range.previousStartMs && timestamp < range.currentStartMs;
    if (!isCurrent && !isPrevious) continue;

    if (isPrevious) {
      pageViewsPrevious += 1;
      previousVisitors.add(event.visitorId);
      if (event.kind === "pattern") patternViewsPrevious += 1;
      continue;
    }

    pageViews += 1;
    currentVisitors.add(event.visitorId);

    const bucket = dailyBuckets.get(new Date(timestamp).toISOString().slice(0, 10));
    if (bucket) {
      bucket.pageViews += 1;
      bucket.visitors.add(event.visitorId);
      if (event.kind === "pattern") bucket.patternViews += 1;
    }

    const category = pageCategory(event);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);

    const sourceLabel = referrerLabel(event.referrer);
    referrerCounts.set(sourceLabel, (referrerCounts.get(sourceLabel) ?? 0) + 1);

    if (event.kind === "pattern" && event.patternSlug) {
      patternViews += 1;
      patternsViewed.add(event.patternSlug);
      const stats = patternStats.get(event.patternSlug) ?? { views: 0, visitors: new Set<string>() };
      stats.views += 1;
      stats.visitors.add(event.visitorId);
      patternStats.set(event.patternSlug, stats);
    }
  }

  const daily: DailyAnalyticsPoint[] = Array.from(dailyBuckets.entries()).map(([date, bucket]) => ({
    date,
    pageViews: bucket.pageViews,
    visitors: bucket.visitors.size,
    patternViews: bucket.patternViews,
  }));

  const topPatterns: TopPatternAnalytics[] = Array.from(patternStats.entries())
    .map(([slug, stats]) => ({
      slug,
      name: patternNames.get(slug) ?? slug,
      views: stats.views,
      visitors: stats.visitors.size,
      share: patternViews > 0 ? stats.views / patternViews : 0,
    }))
    .sort((left, right) => right.views - left.views || left.name.localeCompare(right.name, "fr"))
    .slice(0, 6);

  const pageBreakdown: PageBreakdownAnalytics[] = PAGE_CATEGORY_ORDER.filter(
    (key) => (categoryCounts.get(key) ?? 0) > 0,
  ).map((key) => {
    const views = categoryCounts.get(key) ?? 0;
    return {
      key,
      label: PAGE_CATEGORY_LABELS[key],
      views,
      share: pageViews > 0 ? views / pageViews : 0,
    };
  });

  const referrers: ReferrerAnalytics[] = Array.from(referrerCounts.entries())
    .map(([label, views]) => ({
      source: label,
      label,
      views,
      share: pageViews > 0 ? views / pageViews : 0,
    }))
    .sort((left, right) => right.views - left.views || left.label.localeCompare(right.label, "fr"))
    .slice(0, 5);

  return {
    period: { days: range.days, startDate: range.startDate, endDate: range.endDate },
    kpis: {
      pageViews,
      pageViewsPrevious,
      uniqueVisitors: currentVisitors.size,
      uniqueVisitorsPrevious: previousVisitors.size,
      patternViews,
      patternViewsPrevious,
      patternsViewed: patternsViewed.size,
    },
    daily,
    topPatterns,
    pageBreakdown,
    referrers,
  };
}

/* -------------------------------------------------------------------------- */
/*  Tableau de bord complet                                                   */
/* -------------------------------------------------------------------------- */

export interface RecentCommentAnalytics {
  id: number;
  patternSlug: string;
  patternName: string;
  author: string;
  message: string;
  createdAt: string;
  photoCount: number;
}

export interface RecentPatternAnalytics {
  slug: string;
  name: string;
  width: number;
  height: number;
  beads: number;
  tags: string[];
  updatedAt: string;
  views: number;
}

export interface DashboardStats extends AnalyticsAggregate {
  allTime: { pageViews: number; uniqueVisitors: number; since: string | null };
  catalogue: {
    totalPatterns: number;
    totalComments: number;
    commentsInPeriod: number;
    totalPhotos: number;
    photoBytes: number;
    recentComments: RecentCommentAnalytics[];
    recentPatterns: RecentPatternAnalytics[];
  };
  limits: {
    maxPatterns: number;
    maxComments: number;
    maxPhotos: number;
    maxUploadBytes: number;
  };
  storage: { database: "local" | "remote"; label: string };
}

export async function getDashboardStats(
  options: { days?: unknown; now?: Date } = {},
): Promise<DashboardStats> {
  const days = normalizePeriod(options.days);
  const now = options.now ?? new Date();
  const range = buildAnalyticsRange(days, now);
  const db = await getDb();

  const patterns = await listPatterns();
  const patternNames = new Map(patterns.map((pattern) => [pattern.slug, pattern.name]));

  const [eventsResult, recentCommentsResult, totalCommentsResult, photosResult, commentsInPeriodResult, allTimeResult] =
    await Promise.all([
      db.execute({
        sql: `SELECT kind, path, pattern_slug, visitor_id, referrer, created_at
              FROM analytics_events
              WHERE created_at >= ? AND created_at < ?
              ORDER BY created_at ASC
              LIMIT 200000`,
        args: [new Date(range.previousStartMs).toISOString(), new Date(range.currentEndMs).toISOString()],
      }),
      db.execute({
        sql: `SELECT c.id, c.pattern_slug, c.author, c.message, c.created_at,
                     (SELECT COUNT(*) FROM pattern_photos p WHERE p.comment_id = c.id) AS photo_count
              FROM pattern_comments c
              ORDER BY c.created_at DESC, c.id DESC
              LIMIT 6`,
      }),
      db.execute("SELECT COUNT(*) AS total FROM pattern_comments"),
      db.execute("SELECT COUNT(*) AS total, COALESCE(SUM(size), 0) AS bytes FROM pattern_photos"),
      db.execute({
        sql: "SELECT COUNT(*) AS total FROM pattern_comments WHERE created_at >= ? AND created_at < ?",
        args: [new Date(range.currentStartMs).toISOString(), new Date(range.currentEndMs).toISOString()],
      }),
      db.execute(
        "SELECT COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors, MIN(created_at) AS since FROM analytics_events",
      ),
    ]);

  const events: AggregateEventInput[] = eventsResult.rows.map((row) => ({
    kind: String(row.kind),
    path: String(row.path),
    patternSlug: row.pattern_slug === null || row.pattern_slug === undefined ? null : String(row.pattern_slug),
    visitorId: String(row.visitor_id),
    referrer: String(row.referrer ?? ""),
    createdAt: String(row.created_at),
  }));

  const aggregate = aggregateAnalytics(events, patterns, days, now);

  // Vues de la période par modèle, pour la liste des derniers modèles.
  const periodViewsBySlug = new Map<string, number>();
  for (const event of events) {
    if (event.kind !== "pattern" || !event.patternSlug) continue;
    const timestamp = Date.parse(event.createdAt);
    if (timestamp < range.currentStartMs || timestamp >= range.currentEndMs) continue;
    periodViewsBySlug.set(event.patternSlug, (periodViewsBySlug.get(event.patternSlug) ?? 0) + 1);
  }

  const recentComments: RecentCommentAnalytics[] = recentCommentsResult.rows.map((row) => {
    const patternSlug = String(row.pattern_slug);
    return {
      id: Number(row.id),
      patternSlug,
      patternName: patternNames.get(patternSlug) ?? patternSlug,
      author: String(row.author ?? ""),
      message: String(row.message ?? ""),
      createdAt: String(row.created_at),
      photoCount: Number(row.photo_count ?? 0),
    };
  });

  const recentPatterns: RecentPatternAnalytics[] = [...patterns]
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, 5)
    .map((pattern) => ({
      slug: pattern.slug,
      name: pattern.name,
      width: pattern.width,
      height: pattern.height,
      beads: pattern.beads,
      tags: pattern.tags,
      updatedAt: pattern.updatedAt,
      views: periodViewsBySlug.get(pattern.slug) ?? 0,
    }));

  const allTimeRow = allTimeResult.rows[0];
  const databaseConfig = resolveDatabaseConfig();

  return {
    ...aggregate,
    allTime: {
      pageViews: Number(allTimeRow?.views ?? 0),
      uniqueVisitors: Number(allTimeRow?.visitors ?? 0),
      since: allTimeRow?.since ? String(allTimeRow.since) : null,
    },
    catalogue: {
      totalPatterns: patterns.length,
      totalComments: Number(totalCommentsResult.rows[0]?.total ?? 0),
      commentsInPeriod: Number(commentsInPeriodResult.rows[0]?.total ?? 0),
      totalPhotos: Number(photosResult.rows[0]?.total ?? 0),
      photoBytes: Number(photosResult.rows[0]?.bytes ?? 0),
      recentComments,
      recentPatterns,
    },
    limits: {
      maxPatterns: envPositiveInt("ATELIER29_MAX_PATTERNS", DEFAULT_MAX_PATTERNS),
      maxComments: envPositiveInt("ATELIER29_MAX_COMMENTS", DEFAULT_MAX_COMMENTS),
      maxPhotos: envPositiveInt("ATELIER29_MAX_PHOTOS", DEFAULT_MAX_PHOTOS),
      maxUploadBytes: envPositiveInt("ATELIER29_MAX_UPLOAD_BYTES", DEFAULT_MAX_UPLOAD_BYTES),
    },
    storage: {
      database: databaseConfig.local ? "local" : "remote",
      label: databaseConfig.local ? "SQLite locale" : "Turso (libSQL distant)",
    },
  };
}
