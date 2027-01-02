import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { compileGrid } from "./grid";
import { SEED_PATTERNS } from "./seeds";

/**
 * Accès à la base libSQL.
 *
 * - En local (par défaut) : fichier SQLite `data/atelier29.db` (ou ATELIER29_DB_PATH).
 * - En production : Turso, via TURSO_DATABASE_URL et TURSO_AUTH_TOKEN.
 *
 * Le schéma est créé automatiquement au premier accès et la galerie est
 * initialisée avec les modèles de départ si la base est vide.
 */

export interface DatabaseConfig {
  url: string;
  authToken?: string;
  local: boolean;
}

export function resolveDatabaseConfig(): DatabaseConfig {
  const remote = process.env.TURSO_DATABASE_URL?.trim();
  if (remote) {
    return { url: remote, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined, local: false };
  }

  const configuredPath = process.env.ATELIER29_DB_PATH?.trim();
  if (configuredPath === ":memory:") {
    return { url: ":memory:", local: true };
  }

  const filePath = path.resolve(
    /*turbopackIgnore: true*/ configuredPath || path.join(process.cwd(), "data", "atelier29.db"),
  );
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  return { url: `file:${filePath}`, local: true };
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS patterns (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     slug TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     tags TEXT NOT NULL DEFAULT '[]',
     cells TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_patterns_updated_at ON patterns (updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS meta (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS pattern_comments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     pattern_slug TEXT NOT NULL,
     author TEXT NOT NULL DEFAULT '',
     message TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_pattern_comments_slug
     ON pattern_comments (pattern_slug, created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS pattern_photos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     comment_id INTEGER NOT NULL,
     filename TEXT NOT NULL UNIQUE,
     mime_type TEXT NOT NULL,
     size INTEGER NOT NULL,
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_pattern_photos_comment ON pattern_photos (comment_id)`,
  `CREATE TABLE IF NOT EXISTS analytics_events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL DEFAULT 'page',
     path TEXT NOT NULL,
     pattern_slug TEXT,
     visitor_id TEXT NOT NULL,
     referrer TEXT NOT NULL DEFAULT '',
     country TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON analytics_events (created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_pattern ON analytics_events (pattern_slug, created_at)`,
];

async function initialize(db: Client, config: DatabaseConfig): Promise<void> {
  if (config.local) {
    try {
      await db.execute("PRAGMA busy_timeout = 5000");
    } catch {
      // Certaines versions de libSQL refusent ce pragma : sans conséquence pour un usage local.
    }
  }

  await db.batch(SCHEMA, "write");

  const seededFlag = await db.execute({ sql: "SELECT value FROM meta WHERE key = ?", args: ["seeded"] });
  if (seededFlag.rows.length > 0) return;

  const countResult = await db.execute("SELECT COUNT(*) AS total FROM patterns");
  const total = Number(countResult.rows[0]?.total ?? 0);
  const now = new Date().toISOString();

  if (total === 0) {
    const statements = SEED_PATTERNS.map((seed) => {
      const { cells } = compileGrid(seed.rows, seed.legend);
      return {
        sql: `INSERT OR IGNORE INTO patterns (slug, name, description, tags, cells, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [seed.slug, seed.name, seed.description, JSON.stringify(seed.tags), JSON.stringify(cells), now, now],
      };
    });
    statements.push({
      sql: "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
      args: ["seeded", now],
    });
    await db.batch(statements, "write");
  } else {
    await db.execute({ sql: "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", args: ["seeded", now] });
  }
}

async function connect(): Promise<Client> {
  const config = resolveDatabaseConfig();
  const db = createClient({ url: config.url, authToken: config.authToken });
  await initialize(db, config);
  return db;
}

declare global {
  var __atelier29DbPromise: Promise<Client> | undefined;
}

/** Client libSQL unique par processus (initialisation faite au premier appel). */
export function getDb(): Promise<Client> {
  if (!globalThis.__atelier29DbPromise) {
    globalThis.__atelier29DbPromise = connect().catch((error) => {
      globalThis.__atelier29DbPromise = undefined;
      throw error;
    });
  }
  return globalThis.__atelier29DbPromise;
}

/** Ferme et oublie le client courant (tests, scripts d'administration). */
export async function closeDb(): Promise<void> {
  const pending = globalThis.__atelier29DbPromise;
  globalThis.__atelier29DbPromise = undefined;
  if (pending) {
    try {
      const db = await pending;
      db.close();
    } catch {
      // Rien à fermer.
    }
  }
}
