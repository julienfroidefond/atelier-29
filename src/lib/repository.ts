import type { Row } from "@libsql/client";
import { getDb } from "./db";
import { AppError } from "./errors";
import { analyzeCells, createEmptyCells, getGridDimensions, normalizeCells } from "./grid";
import { envPositiveInt, withProcessLock } from "./security";
import { slugify } from "./slug";
import type { Cells, Pattern, PatternSummary } from "./types";

/**
 * Dépôt des modèles : seule couche qui parle SQL.
 * L'API REST et le serveur MCP passent tous les deux par ici.
 */

function parseJson<T>(raw: unknown, fallback: T): T {
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
}

function rowToPattern(row: Row): Pattern {
  const normalized = normalizeCells(parseJson<unknown>(row.cells, []));
  const cells: Cells = normalized.issues.length > 0 ? createEmptyCells() : normalized.cells;
  const { width, height } = getGridDimensions(cells);
  const tagsRaw = parseJson<unknown>(row.tags, []);
  const tags = Array.isArray(tagsRaw) ? tagsRaw.filter((tag): tag is string => typeof tag === "string") : [];

  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description ?? ""),
    tags,
    cells,
    width,
    height,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function summarizePattern(pattern: Pattern): PatternSummary {
  const analysis = analyzeCells(pattern.cells);
  return {
    slug: pattern.slug,
    name: pattern.name,
    description: pattern.description,
    tags: pattern.tags,
    beads: analysis.beads,
    colors: analysis.colors,
    width: pattern.width,
    height: pattern.height,
    updatedAt: pattern.updatedAt,
  };
}

/* -------------------------------------------------------------------------- */
/*  Lecture                                                                   */
/* -------------------------------------------------------------------------- */

export interface ListPatternsOptions {
  tag?: string;
  q?: string;
}

export async function listPatterns(options: ListPatternsOptions = {}): Promise<PatternSummary[]> {
  const db = await getDb();
  const result = await db.execute("SELECT * FROM patterns ORDER BY updated_at DESC, id DESC");
  const patterns = result.rows.map(rowToPattern).map(summarizePattern);

  const tag = options.tag?.trim().toLowerCase().replace(/^#+/, "");
  const needle = options.q?.trim().toLowerCase();

  return patterns.filter((pattern) => {
    if (tag && !pattern.tags.includes(tag)) return false;
    if (needle) {
      const haystack = `${pattern.name} ${pattern.description} ${pattern.tags.join(" ")}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

export async function getPatternBySlug(slug: string): Promise<Pattern | null> {
  const db = await getDb();
  const result = await db.execute({ sql: "SELECT * FROM patterns WHERE slug = ? LIMIT 1", args: [slug] });
  const row = result.rows[0];
  return row ? rowToPattern(row) : null;
}

/* -------------------------------------------------------------------------- */
/*  Écriture                                                                  */
/* -------------------------------------------------------------------------- */

async function slugExists(slug: string): Promise<boolean> {
  const db = await getDb();
  const result = await db.execute({ sql: "SELECT 1 AS found FROM patterns WHERE slug = ? LIMIT 1", args: [slug] });
  return result.rows.length > 0;
}

async function uniqueSlug(base: string): Promise<string> {
  const root = base.slice(0, 68).replace(/-+$/g, "") || "modele";
  let candidate = root;
  let suffix = 2;
  while (await slugExists(candidate)) {
    candidate = `${root}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export interface CreatePatternRecord {
  name: string;
  description: string;
  tags: string[];
  cells: Cells;
  /** Slug explicitement demandé ; s'il est déjà pris, une erreur 409 est levée. */
  slug?: string;
}

/** Plafond de modèles (protège la base et le rendu des pages). */
export const DEFAULT_MAX_PATTERNS = 500;

export async function createPattern(input: CreatePatternRecord): Promise<Pattern> {
  return withProcessLock("patterns-create", async () => {
    const db = await getDb();
    const maxPatterns = envPositiveInt("ATELIER29_MAX_PATTERNS", DEFAULT_MAX_PATTERNS);
    const countResult = await db.execute("SELECT COUNT(*) AS total FROM patterns");
    if (Number(countResult.rows[0]?.total ?? 0) >= maxPatterns) {
      throw new AppError(
        `Le nombre maximal de modèles (${maxPatterns}) est atteint. Supprimez un modèle avant d'en créer un nouveau.`,
        507,
      );
    }

    let slug: string;

    if (input.slug) {
      if (await slugExists(input.slug)) {
        throw new AppError(`Un modèle utilise déjà l'adresse « ${input.slug} ». Choisissez un autre slug ou modifiez le modèle existant.`, 409);
      }
      slug = input.slug;
    } else {
      slug = await uniqueSlug(slugify(input.name));
    }

    const now = new Date().toISOString();
    const result = await db.execute({
      sql: `INSERT INTO patterns (slug, name, description, tags, cells, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [slug, input.name, input.description, JSON.stringify(input.tags), JSON.stringify(input.cells), now, now],
    });

    const created = await getById(Number(result.lastInsertRowid));
    if (!created) throw new AppError("Le modèle vient d'être créé mais n'a pas pu être relu.", 500);
    return created;
  });
}

async function getById(id: number): Promise<Pattern | null> {
  const db = await getDb();
  const result = await db.execute({ sql: "SELECT * FROM patterns WHERE id = ? LIMIT 1", args: [id] });
  const row = result.rows[0];
  return row ? rowToPattern(row) : null;
}

export interface UpdatePatternRecord {
  name?: string;
  description?: string;
  tags?: string[];
  cells?: Cells;
}

export async function updatePattern(slug: string, changes: UpdatePatternRecord): Promise<Pattern | null> {
  const existing = await getPatternBySlug(slug);
  if (!existing) return null;

  const next = {
    name: changes.name ?? existing.name,
    description: changes.description ?? existing.description,
    tags: changes.tags ?? existing.tags,
    cells: changes.cells ?? existing.cells,
  };
  const { width, height } = getGridDimensions(next.cells);
  const now = new Date().toISOString();

  const db = await getDb();
  await db.execute({
    sql: `UPDATE patterns
          SET name = ?, description = ?, tags = ?, cells = ?, updated_at = ?
          WHERE id = ?`,
    args: [next.name, next.description, JSON.stringify(next.tags), JSON.stringify(next.cells), now, existing.id],
  });

  return {
    ...existing,
    ...next,
    width,
    height,
    updatedAt: now,
  };
}

export async function deletePattern(slug: string): Promise<boolean> {
  const db = await getDb();
  const result = await db.execute({ sql: "DELETE FROM patterns WHERE slug = ?", args: [slug] });
  return result.rowsAffected > 0;
}

/** Nombre total de modèles (utilisé par les pages et l'outil MCP list_patterns). */
export async function countPatterns(): Promise<number> {
  const db = await getDb();
  const result = await db.execute("SELECT COUNT(*) AS total FROM patterns");
  return Number(result.rows[0]?.total ?? 0);
}

export interface PatternCardData extends PatternSummary {
  cells: Cells;
}

/** Galerie : résumés accompagnés des cellules pour afficher les vignettes. */
export async function listPatternCards(options: ListPatternsOptions = {}): Promise<PatternCardData[]> {
  const db = await getDb();
  const result = await db.execute("SELECT * FROM patterns ORDER BY updated_at DESC, id DESC");
  const tag = options.tag?.trim().toLowerCase().replace(/^#+/, "");
  const needle = options.q?.trim().toLowerCase();

  return result.rows
    .map(rowToPattern)
    .filter((pattern) => {
      if (tag && !pattern.tags.includes(tag)) return false;
      if (needle) {
        const haystack = `${pattern.name} ${pattern.description} ${pattern.tags.join(" ")}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    })
    .map((pattern) => ({ ...summarizePattern(pattern), cells: pattern.cells }));
}
