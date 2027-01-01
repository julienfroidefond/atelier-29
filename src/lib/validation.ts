import { z } from "zod";
import { PatternValidationError } from "./errors";
import { compileGrid, isEmptyCells, normalizeCells } from "./grid";
import { isValidSlug, slugify } from "./slug";
import type { Cells } from "./types";

export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 600;
export const MAX_TAGS = 8;
export const MAX_TAG_LENGTH = 24;

/* -------------------------------------------------------------------------- */
/*  Schémas d'entrée (partagés entre l'outil MCP et l'API REST)               */
/* -------------------------------------------------------------------------- */

const nameField = z
  .string()
  .trim()
  .min(1, "Le nom est obligatoire.")
  .max(MAX_NAME_LENGTH, `Le nom ne doit pas dépasser ${MAX_NAME_LENGTH} caractères.`)
  .describe("Nom du modèle, affiché sur la fiche et dans la galerie (1 à 80 caractères).");

const descriptionField = z
  .string()
  .trim()
  .max(MAX_DESCRIPTION_LENGTH, `La description ne doit pas dépasser ${MAX_DESCRIPTION_LENGTH} caractères.`)
  .describe("Quelques phrases pour décrire le modèle (600 caractères maximum).");

const tagsField = z
  .array(z.string())
  .max(24, "Trop de tags fournis.")
  .describe("Mots-clés libres (8 au maximum, 24 caractères chacun). Les majuscules et # sont normalisés.");

const rowsField = z
  .array(z.string())
  .describe(
    "Grille textuelle de dimensions libres (1 à 256 lignes, 1 à 256 colonnes, 65 536 cellules au maximum) : une chaîne par ligne, toutes de même longueur. « . » (point) marque une case vide ; chaque autre caractère doit être défini dans legend. À fournir avec legend.",
  );

const legendField = z
  .record(z.string(), z.string())
  .describe(
    'Légende de la grille : objet associant chaque symbole de rows à une couleur. Une couleur est un code de perle ("01" à "40") ou un hexadécimal ("#D63A2E"), converti vers la perle la plus proche. Exemple : {"R":"10","W":"01","o":"#F08B2E"}.',
  );

const cellsField = z
  .array(z.array(z.string().nullable()))
  .describe(
    'Alternative à rows + legend : matrice rectangulaire de dimensions libres (1 à 256 lignes et colonnes, 65 536 cellules au maximum). Chaque cellule contient un code de perle ("01" à "40") ou null pour une case vide.',
  );

const slugField = z
  .string()
  .trim()
  .min(1, "Le slug ne peut pas être vide.")
  .max(80, "Le slug ne doit pas dépasser 80 caractères.")
  .describe("Identifiant d'URL, sans espaces ni accents (optionnel : dérivé du nom s'il est omis).");

/** Champs de l'outil MCP `create_pattern`. */
export const createPatternShape = {
  name: nameField,
  slug: slugField.optional(),
  description: descriptionField.optional(),
  tags: tagsField.optional(),
  rows: rowsField.optional(),
  legend: legendField.optional(),
  cells: cellsField.optional(),
};

/** Champs de l'outil MCP `update_pattern` (le slug sert à désigner le modèle). */
export const updatePatternShape = {
  slug: slugField,
  name: nameField.optional(),
  description: descriptionField.optional(),
  tags: tagsField.optional(),
  rows: rowsField.optional(),
  legend: legendField.optional(),
  cells: cellsField.optional(),
};

const createPatternSchema = z.object(createPatternShape);
const updateBodySchema = z.object({
  name: nameField.optional(),
  description: descriptionField.optional(),
  tags: tagsField.optional(),
  rows: rowsField.optional(),
  legend: legendField.optional(),
  cells: cellsField.optional(),
});

export type CreatePatternPayload = z.infer<typeof createPatternSchema>;
export type UpdatePatternPayload = z.infer<typeof updateBodySchema>;

/* -------------------------------------------------------------------------- */
/*  Normalisation                                                             */
/* -------------------------------------------------------------------------- */

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.map(String).join(".");
    return path ? `${path} : ${issue.message}` : issue.message;
  });
}

function normalizeTags(tags: string[] | undefined, provided: boolean, issues: string[]): string[] | undefined {
  if (!provided) return undefined;
  const cleaned: string[] = [];
  for (const raw of tags ?? []) {
    const tag = raw
      .replace(/^#+/, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    if (!tag) continue;
    if (tag.length > MAX_TAG_LENGTH) {
      issues.push(`Le tag « ${tag} » dépasse ${MAX_TAG_LENGTH} caractères.`);
      continue;
    }
    if (!cleaned.includes(tag)) cleaned.push(tag);
  }
  if (cleaned.length > MAX_TAGS) {
    issues.push(`Le modèle ne peut pas porter plus de ${MAX_TAGS} tags.`);
  }
  return cleaned;
}

interface GridFields {
  rows?: string[];
  legend?: Record<string, string>;
  cells?: (string | null)[][];
}

function resolveCells(input: GridFields, required: boolean): { cells?: Cells; notes: string[] } {
  const hasRows = input.rows !== undefined;
  const hasLegend = input.legend !== undefined;
  const hasCells = input.cells !== undefined;

  if (hasRows || hasLegend) {
    if (hasCells) {
      throw new PatternValidationError(["Fournissez soit rows + legend, soit cells, mais pas les deux à la fois."]);
    }
    if (!hasRows) {
      throw new PatternValidationError(["rows est requis lorsque legend est fourni."]);
    }
    if (!hasLegend) {
      throw new PatternValidationError([
        "legend est requis avec rows : associez chaque symbole à un code de perle (01 à 40) ou à une couleur hexadécimale.",
      ]);
    }
    const compiled = compileGrid(input.rows, input.legend);
    if (isEmptyCells(compiled.cells)) {
      throw new PatternValidationError(["La grille est vide : placez au moins une perle avant d'enregistrer le modèle."]);
    }
    return compiled;
  }

  if (hasCells) {
    const normalized = normalizeCells(input.cells);
    if (normalized.issues.length > 0) throw new PatternValidationError(normalized.issues);
    if (isEmptyCells(normalized.cells)) {
      throw new PatternValidationError(["La grille est vide : placez au moins une perle avant d'enregistrer le modèle."]);
    }
    return { cells: normalized.cells, notes: [] };
  }

  if (required) {
    throw new PatternValidationError([
      "La grille du modèle est obligatoire : fournissez rows + legend (lignes de symboles de même longueur) ou cells (matrice rectangulaire).",
    ]);
  }
  return { notes: [] };
}

/* -------------------------------------------------------------------------- */
/*  Point d'entrée : création                                                 */
/* -------------------------------------------------------------------------- */

export interface ParsedCreateInput {
  name: string;
  /** Slug explicitement demandé (déjà nettoyé), ou undefined pour le dériver du nom. */
  slug?: string;
  description: string;
  tags: string[];
  cells: Cells;
  notes: string[];
}

export function parseCreateInput(payload: unknown): ParsedCreateInput {
  const parsed = createPatternSchema.safeParse(payload);
  if (!parsed.success) throw new PatternValidationError(formatZodIssues(parsed.error));
  const data = parsed.data;

  const issues: string[] = [];
  const tags = normalizeTags(data.tags, data.tags !== undefined, issues) ?? [];
  const grid = resolveCells(data, true);

  let explicitSlug: string | undefined;
  if (data.slug !== undefined) {
    const candidate = slugify(data.slug);
    if (!isValidSlug(candidate)) issues.push("Le slug fourni n'est pas valide.");
    else explicitSlug = candidate;
  }

  if (issues.length > 0 || !grid.cells) {
    throw new PatternValidationError(issues.length ? issues : ["Grille manquante."]);
  }

  return {
    name: data.name,
    slug: explicitSlug,
    description: data.description ?? "",
    tags,
    cells: grid.cells,
    notes: grid.notes,
  };
}

/* -------------------------------------------------------------------------- */
/*  Point d'entrée : modification                                             */
/* -------------------------------------------------------------------------- */

export interface ParsedUpdateInput {
  name?: string;
  description?: string;
  tags?: string[];
  cells?: Cells;
  notes: string[];
}

export function parseUpdateInput(payload: unknown): ParsedUpdateInput {
  const parsed = updateBodySchema.safeParse(payload);
  if (!parsed.success) throw new PatternValidationError(formatZodIssues(parsed.error));
  const data = parsed.data;

  const issues: string[] = [];
  const hasName = data.name !== undefined;
  const hasDescription = data.description !== undefined;
  const hasTags = data.tags !== undefined;
  const hasGrid = data.rows !== undefined || data.legend !== undefined || data.cells !== undefined;

  if (!hasName && !hasDescription && !hasTags && !hasGrid) {
    throw new PatternValidationError([
      "Aucune modification fournie : indiquez au moins name, description, tags ou une nouvelle grille (rows + legend, ou cells).",
    ]);
  }

  const tags = normalizeTags(data.tags, hasTags, issues);
  const grid = resolveCells(data, false);

  if (issues.length > 0) throw new PatternValidationError(issues);

  return {
    name: hasName ? data.name : undefined,
    description: hasDescription ? data.description : undefined,
    tags,
    cells: grid.cells,
    notes: grid.notes,
  };
}

/** Sérialise les avertissements non bloquants en fin de réponse. */
export function notesSuffix(notes: string[]): string {
  return notes.length > 0 ? `\n\nNotes :\n- ${notes.join("\n- ")}` : "";
}
