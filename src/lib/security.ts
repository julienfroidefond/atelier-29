import { createHash, timingSafeEqual } from "node:crypto";
import net from "node:net";
import { AppError } from "./errors";

/**
 * Garde-fous transverses de l'application : limites de corps de requête,
 * limitation de débit en mémoire et plafonds de concurrence pour les
 * opérations coûteuses (sharp, stockage disque).
 *
 * L'instance tourne dans un seul conteneur (limite mémoire 1 Go) : ces
 * protections sont volontairement globales au processus, en plus des limites
 * par adresse IP.
 */

/** Corps JSON maximal pour les mutations de l'API REST (2 Mo). */
export const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;
/** Corps JSON-RPC maximal pour l'endpoint MCP (16 Mo : images base64 10 Mo). */
export const MAX_MCP_BODY_BYTES = 16 * 1024 * 1024;
/** Délai maximal de lecture d'un corps de requête. */
export const BODY_READ_TIMEOUT_MS = 30_000;

function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} Mo`;
}

function readDeclaredContentLength(request: Request): number | null {
  const raw = request.headers.get("content-length");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Lit le corps d'une requête en flux, en refusant dès que la limite est
 * dépassée (y compris sans en-tête Content-Length, en chunked), avec un délai
 * maximal global. Le corps n'est jamais mis en mémoire au-delà de `maxBytes`.
 */
export async function readRequestBodyBytes(
  request: Request,
  maxBytes: number,
  timeoutMs = BODY_READ_TIMEOUT_MS,
): Promise<Uint8Array> {
  const declared = readDeclaredContentLength(request);
  if (declared !== null && declared > maxBytes) {
    throw new AppError(
      `Le corps de la requête dépasse la taille maximale de ${formatMegabytes(maxBytes)}.`,
      413,
    );
  }
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, timeoutMs);

  try {
    while (true) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch {
        throw new AppError(
          timedOut
            ? "La lecture de la requête a expiré. Réessayez."
            : "La lecture de la requête a été interrompue.",
          timedOut ? 408 : 400,
        );
      }
      const { done, value } = result;
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new AppError(
          `Le corps de la requête dépasse la taille maximale de ${formatMegabytes(maxBytes)}.`,
          413,
        );
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
  }

  if (timedOut) {
    throw new AppError("La lecture de la requête a expiré. Réessayez.", 408);
  }

  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

/* -------------------------------------------------------------------------- */
/*  Limitation de débit                                                       */
/* -------------------------------------------------------------------------- */

interface RateWindow {
  count: number;
  resetAt: number;
}

interface RateBucket {
  windows: Map<string, RateWindow>;
}

declare global {
  var __atelier29RateBuckets: Map<string, RateBucket> | undefined;
}

function rateBuckets(): Map<string, RateBucket> {
  if (!globalThis.__atelier29RateBuckets) {
    globalThis.__atelier29RateBuckets = new Map();
  }
  return globalThis.__atelier29RateBuckets;
}

const MAX_RATE_WINDOWS_PER_BUCKET = 5_000;

function pruneBucket(bucket: RateBucket, now: number): void {
  if (bucket.windows.size < 2000) return;
  for (const [key, window] of bucket.windows) {
    if (window.resetAt <= now) bucket.windows.delete(key);
  }
  // Borne mémoire : sous un flux d'IP usurpées uniques, on évince les
  // fenêtres les plus anciennes (Map conserve l'ordre d'insertion).
  while (bucket.windows.size >= MAX_RATE_WINDOWS_PER_BUCKET) {
    const oldest = bucket.windows.keys().next().value;
    if (oldest === undefined) break;
    bucket.windows.delete(oldest);
  }
}

function consumeRateWindow(
  bucketName: string,
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const buckets = rateBuckets();
  let bucket = buckets.get(bucketName);
  if (!bucket) {
    bucket = { windows: new Map() };
    buckets.set(bucketName, bucket);
  }
  pruneBucket(bucket, now);

  const current = bucket.windows.get(key);
  if (current && current.resetAt > now) {
    if (current.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    }
    current.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  bucket.windows.set(key, { count: 1, resetAt: now + windowMs });
  return { allowed: true, retryAfterSeconds: 0 };
}

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitPolicy {
  bucket: string;
  perIp: RateLimitRule;
  global: RateLimitRule;
}

// Pour les proxys locaux (Traefik, cloudflared, Docker), l'adresse du dernier
// saut est privée/boucle locale : on remonte la chaîne X-Forwarded-For pour
// retrouver l'IP publique du client. Les limites globales restent la vraie
// protection même si cette clé est contournée.
function isPrivateOrLoopback(address: string): boolean {
  const clean = address.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const family = net.isIP(clean);
  if (family === 0) return true;
  if (family === 4) {
    const parts = clean.split(".").map((part) => Number(part));
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const lower = clean.toLowerCase();
  return (
    lower === "::" ||
    lower === "::1" ||
    lower.startsWith("::ffff:127.") ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd")
  );
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (let index = entries.length - 1; index >= 0; index--) {
      const entry = entries[index];
      if (!isPrivateOrLoopback(entry)) return entry.slice(0, 100);
    }
    if (entries.length > 0) return entries[entries.length - 1].slice(0, 100);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 100);
  return "unknown";
}

/** Applique un quota par IP et un plafond global ; lève une AppError 429 sinon. */
export function enforceRateLimit(request: Request, policy: RateLimitPolicy): void {
  const now = Date.now();
  const ip = getClientIp(request);

  const perIp = consumeRateWindow(
    policy.bucket,
    `ip:${ip}`,
    policy.perIp.limit,
    policy.perIp.windowMs,
    now,
  );
  if (!perIp.allowed) {
    throw new AppError(
      `Trop de requêtes. Réessayez dans ${perIp.retryAfterSeconds} seconde(s).`,
      429,
    );
  }

  const global = consumeRateWindow(
    `${policy.bucket}:global`,
    "global",
    policy.global.limit,
    policy.global.windowMs,
    now,
  );
  if (!global.allowed) {
    throw new AppError(
      `Le service reçoit trop de requêtes. Réessayez dans ${global.retryAfterSeconds} seconde(s).`,
      429,
    );
  }
}

/* -------------------------------------------------------------------------- */
/*  Plafonds de concurrence et verrous de processus                           */
/* -------------------------------------------------------------------------- */

export function envPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export class ConcurrencyLimiter {
  private active = 0;

  constructor(private readonly maxActive: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxActive) {
      throw new AppError(
        "Le serveur est momentanément très sollicité. Réessayez dans quelques instants.",
        429,
      );
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
    }
  }
}

/** Plafonds de requêtes lourdes simultanées (corps multipart/JSON en mémoire). */
export const uploadRequestLimiter = new ConcurrencyLimiter(
  envPositiveInt("ATELIER29_MAX_UPLOAD_REQUESTS", 2),
);
export const mcpRequestLimiter = new ConcurrencyLimiter(
  envPositiveInt("ATELIER29_MAX_MCP_REQUESTS", 3),
);
export const mutationRequestLimiter = new ConcurrencyLimiter(
  envPositiveInt("ATELIER29_MAX_MUTATION_REQUESTS", 4),
);

const processLocks = new Map<string, Promise<void>>();

/** Sérialise une section critique dans le processus (quotas disque, etc.). */
export async function withProcessLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  const previous = processLocks.get(name) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => gate);
  processLocks.set(name, tail);

  await previous;
  try {
    return await task();
  } finally {
    release();
    if (processLocks.get(name) === tail) {
      void tail.then(() => {
        if (processLocks.get(name) === tail) processLocks.delete(name);
      });
    }
  }
}

/** Comparaison de jeton à temps constant (hash SHA-256 puis timingSafeEqual). */
export function safeTokenEquals(provided: string, expected: string): boolean {
  const left = createHash("sha256").update(provided, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}
