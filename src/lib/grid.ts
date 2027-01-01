import { PatternValidationError } from "./errors";
import { getBeadColor, isHexColor, nearestBeadColor, normalizeBeadCode, paletteIndex } from "./palette";
import {
  GRID_SIZE,
  MAX_GRID_CELLS,
  MAX_GRID_HEIGHT,
  MAX_GRID_WIDTH,
  MIN_GRID_DIMENSION,
  type BeadColor,
  type Cell,
  type Cells,
  type PaletteUsage,
} from "./types";

export { GRID_SIZE };

/** Caractère réservé aux emplacements vides dans une grille textuelle. */
export const EMPTY_CHAR = ".";
/** Symboles disponibles pour ré-exporter une grille (40 teintes au maximum). */
const EXPORT_SYMBOLS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function createEmptyCells(width: number = GRID_SIZE, height: number = width): Cells {
  return Array.from({ length: Math.max(0, height) }, () => Array.from({ length: Math.max(0, width) }, () => null));
}

export function cloneCells(cells: Cells): Cells {
  return cells.map((row) => [...row]);
}

/** Dimensions d'une grille de cellules (largeur maximale des rangées, hauteur). */
export function getGridDimensions(cells: Cells): { width: number; height: number } {
  let width = 0;
  for (const row of cells) {
    if (row.length > width) width = row.length;
  }
  return { width, height: cells.length };
}

function clampDimension(value: number, max: number): number {
  if (!Number.isFinite(value)) return MIN_GRID_DIMENSION;
  return Math.min(max, Math.max(MIN_GRID_DIMENSION, Math.trunc(value)));
}

/** Redimensionne une grille : conserve le contenu existant, complète de cases vides ou recadre. */
export function resizeCells(cells: Cells, width: number, height: number): Cells {
  const nextWidth = clampDimension(width, MAX_GRID_WIDTH);
  const nextHeight = clampDimension(height, MAX_GRID_HEIGHT);
  return Array.from({ length: nextHeight }, (_, y) =>
    Array.from({ length: nextWidth }, (_, x) => cells[y]?.[x] ?? null),
  );
}

/* -------------------------------------------------------------------------- */
/*  Couleurs : code de perle ou hexadécimal                                   */
/* -------------------------------------------------------------------------- */

export interface ResolvedColor {
  code: string;
  /** Renseigné lorsqu'un hexadécimal a été rapproché d'une perle de la palette. */
  note?: string;
}

/**
 * Résout une couleur fournie par un agent ou un formulaire :
 * - « 10 » ou « 9 » → code de perle de la palette ;
 * - « #D63A2E » → teinte de perle la plus proche (distance Lab), avec une note
 *   si la couleur n'existe pas telle quelle dans la palette.
 */
export function resolveColorSpec(raw: string): ResolvedColor | null {
  const value = raw.trim();
  if (!value) return null;

  const code = normalizeBeadCode(value);
  if (code) return { code };

  if (isHexColor(value)) {
    const match = nearestBeadColor(value);
    if (!match) return null;
    const normalized = `#${value.replace("#", "").toUpperCase()}`;
    if (match.exact) return { code: match.color.code };
    return {
      code: match.color.code,
      note: `La teinte ${normalized} n'est pas dans la palette : remplacée par la perle ${match.color.code} (${match.color.name}, ${match.color.hex}).`,
    };
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Grille « symboles + légende » → cellules                                  */
/* -------------------------------------------------------------------------- */

function rowsToLines(rows: unknown): { lines: string[]; issues: string[] } {
  const issues: string[] = [];
  if (!Array.isArray(rows)) {
    return {
      lines: [],
      issues: [`La grille (rows) doit être une liste de lignes de symboles (1 à ${MAX_GRID_HEIGHT} lignes, ${MAX_GRID_WIDTH} caractères au maximum par ligne).`],
    };
  }
  if (rows.length === 0) {
    issues.push("La grille (rows) doit comporter au moins une ligne.");
  }
  if (rows.length > MAX_GRID_HEIGHT) {
    issues.push(`La grille ne peut pas dépasser ${MAX_GRID_HEIGHT} lignes (reçu : ${rows.length}).`);
  }

  const lines: string[] = [];
  rows.forEach((row, index) => {
    let text: string;
    if (typeof row === "string") {
      text = row;
    } else if (Array.isArray(row) && row.every((value) => typeof value === "string")) {
      text = row.join("");
    } else {
      issues.push(`Ligne ${index + 1} : une chaîne de caractères est attendue.`);
      return;
    }
    lines.push(text);
  });

  if (lines.length > 0) {
    const expectedWidth = Array.from(lines[0]).length;
    if (expectedWidth < MIN_GRID_DIMENSION) {
      issues.push("La grille doit comporter au moins une colonne.");
    }
    if (expectedWidth > MAX_GRID_WIDTH) {
      issues.push(`La grille ne peut pas dépasser ${MAX_GRID_WIDTH} colonnes (reçu : ${expectedWidth}).`);
    }
    lines.forEach((text, index) => {
      const chars = Array.from(text);
      if (chars.length !== expectedWidth) {
        issues.push(`Ligne ${index + 1} : ${expectedWidth} caractères attendus, reçu ${chars.length}.`);
      }
    });
    if (expectedWidth >= MIN_GRID_DIMENSION && rows.length * expectedWidth > MAX_GRID_CELLS) {
      issues.push(`La grille dépasse la limite de ${MAX_GRID_CELLS} cellules (${rows.length} × ${expectedWidth}).`);
    }
  }

  return { lines, issues };
}

function parseLegend(legend: unknown): { map: Map<string, string>; notes: string[]; issues: string[] } {
  const map = new Map<string, string>();
  const notes = new Set<string>();
  const issues: string[] = [];

  if (legend === undefined || legend === null) {
    return { map, notes: [], issues: ["La légende (legend) est obligatoire avec une grille textuelle."] };
  }
  if (typeof legend !== "object" || Array.isArray(legend)) {
    return { map, notes: [], issues: ["La légende (legend) doit associer chaque symbole à un code de perle ou une couleur hexadécimale."] };
  }

  for (const [rawSymbol, rawColor] of Object.entries(legend as Record<string, unknown>)) {
    const symbolChars = Array.from(rawSymbol);
    if (symbolChars.length !== 1) {
      issues.push(`Légende : le symbole « ${rawSymbol} » doit être un seul caractère.`);
      continue;
    }
    if (rawSymbol === EMPTY_CHAR || rawSymbol === " ") {
      issues.push(`Légende : le caractère « ${rawSymbol === " " ? "espace" : EMPTY_CHAR} » est réservé aux cases vides.`);
      continue;
    }
    if (typeof rawColor !== "string" || !rawColor.trim()) {
      issues.push(`Légende : couleur manquante pour le symbole « ${rawSymbol} ».`);
      continue;
    }
    const resolved = resolveColorSpec(rawColor);
    if (!resolved) {
      issues.push(
        `Légende : « ${rawColor} » n'est pas une couleur valide pour « ${rawSymbol} » (utilisez un code de perle de 01 à 40 ou un hexadécimal #RRGGBB).`,
      );
      continue;
    }
    map.set(rawSymbol, resolved.code);
    if (resolved.note) notes.add(resolved.note);
  }

  return { map, notes: [...notes], issues };
}

export interface CompiledGrid {
  cells: Cells;
  /** Avertissements non bloquants (ex. hexadécimal arrondi à la perle la plus proche). */
  notes: string[];
}

/**
 * Compile une grille de dimensions libres écrite en symboles (une ligne par
 * rangée, toutes de même longueur ; « . » pour une case vide) et sa légende
 * (symbole → code de perle ou hex).
 */
export function compileGrid(rows: unknown, legend: unknown): CompiledGrid {
  const { lines, issues } = rowsToLines(rows);
  const parsedLegend = parseLegend(legend);
  issues.push(...parsedLegend.issues);

  const height = lines.length;
  const width = height > 0 ? Array.from(lines[0]).length : 0;
  const validShape =
    height >= MIN_GRID_DIMENSION &&
    height <= MAX_GRID_HEIGHT &&
    width >= MIN_GRID_DIMENSION &&
    width <= MAX_GRID_WIDTH &&
    height * width <= MAX_GRID_CELLS &&
    lines.every((line) => Array.from(line).length === width);

  const cells = validShape ? createEmptyCells(width, height) : createEmptyCells();
  const missingSymbols = new Set<string>();

  if (validShape) {
    for (let y = 0; y < height; y++) {
      const chars = Array.from(lines[y]);
      for (let x = 0; x < width; x++) {
        const symbol = chars[x];
        if (symbol === EMPTY_CHAR) {
          cells[y][x] = null;
          continue;
        }
        const code = parsedLegend.map.get(symbol);
        if (code) {
          cells[y][x] = code;
        } else if (symbol === " " || symbol === "\t") {
          issues.push(`Ligne ${y + 1}, colonne ${x + 1} : espace non autorisé (utilisez « . » pour une case vide).`);
        } else if (!missingSymbols.has(symbol)) {
          missingSymbols.add(symbol);
          issues.push(`Symbole « ${symbol} » absent de la légende (première apparition : ligne ${y + 1}, colonne ${x + 1}).`);
        }
      }
    }
  }

  if (issues.length > 0) throw new PatternValidationError(issues);
  return { cells, notes: parsedLegend.notes };
}

/* -------------------------------------------------------------------------- */
/*  Cellules → grille « symboles + légende »                                  */
/* -------------------------------------------------------------------------- */

export interface SymbolGrid {
  rows: string[];
  legend: Record<string, string>;
}

/**
 * Ré-exporte des cellules sous forme compacte : une ligne de symboles par
 * rangée et la légende correspondante. Pratique pour retravailler un modèle
 * avec un agent, quelle que soit la taille de la grille.
 */
export function cellsToSymbolRows(cells: Cells): SymbolGrid {
  const used = new Set<string>();
  for (const row of cells) {
    for (const code of row) {
      if (code) used.add(code);
    }
  }
  const ordered = [...used].sort((a, b) => paletteIndex(a) - paletteIndex(b));
  if (ordered.length > EXPORT_SYMBOLS.length) {
    throw new Error("Trop de couleurs pour exporter la grille en symboles.");
  }

  const symbolByCode = new Map<string, string>();
  ordered.forEach((code, index) => symbolByCode.set(code, EXPORT_SYMBOLS[index]));

  const rows = cells.map((row) => row.map((code) => (code ? (symbolByCode.get(code) ?? EMPTY_CHAR) : EMPTY_CHAR)).join(""));
  const legend: Record<string, string> = {};
  for (const code of ordered) {
    legend[symbolByCode.get(code)!] = code;
  }
  return { rows, legend };
}

/** Convertit une grille de cellules en lignes textuelles (sans légende). */
export function cellsToLines(cells: Cells, empty = EMPTY_CHAR): string[] {
  return cells.map((row) => row.map((code) => code ?? empty).join(""));
}

/* -------------------------------------------------------------------------- */
/*  Validation des cellules                                                   */
/* -------------------------------------------------------------------------- */

function normalizeCell(value: unknown): Cell | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (!trimmed || trimmed === EMPTY_CHAR) return null;
  return normalizeBeadCode(trimmed) ?? "invalid";
}

export interface NormalizedCells {
  cells: Cells;
  issues: string[];
}

/** Valide et normalise une matrice rectangulaire de codes de perles (ou null), de dimensions libres. */
export function normalizeCells(input: unknown): NormalizedCells {
  const issues: string[] = [];
  if (!Array.isArray(input)) {
    return {
      cells: createEmptyCells(),
      issues: ["La grille (cells) doit être une matrice rectangulaire de codes de perle (ou null)."],
    };
  }
  if (input.length === 0) {
    issues.push("La grille (cells) doit comporter au moins une ligne.");
  }
  if (input.length > MAX_GRID_HEIGHT) {
    issues.push(`La grille (cells) ne peut pas dépasser ${MAX_GRID_HEIGHT} lignes (reçu : ${input.length}).`);
  }

  let width: number | null = null;
  for (let y = 0; y < input.length; y++) {
    const row = input[y];
    if (!Array.isArray(row)) {
      issues.push(`Ligne ${y + 1} : un tableau de cellules est attendu.`);
      continue;
    }
    if (width === null) {
      width = row.length;
      if (width < MIN_GRID_DIMENSION) {
        issues.push("La grille (cells) doit comporter au moins une colonne.");
      }
      if (width > MAX_GRID_WIDTH) {
        issues.push(`La grille (cells) ne peut pas dépasser ${MAX_GRID_WIDTH} colonnes (reçu : ${width}).`);
      }
    } else if (row.length !== width) {
      issues.push(`Ligne ${y + 1} : ${width} cellules attendues, reçu ${row.length}.`);
    }
  }

  if (width !== null && width >= MIN_GRID_DIMENSION && input.length * width > MAX_GRID_CELLS) {
    issues.push(`La grille dépasse la limite de ${MAX_GRID_CELLS} cellules (${input.length} × ${width}).`);
  }

  const safeWidth =
    width !== null && width >= MIN_GRID_DIMENSION && width <= MAX_GRID_WIDTH ? width : GRID_SIZE;
  const safeHeight =
    input.length >= MIN_GRID_DIMENSION && input.length <= MAX_GRID_HEIGHT ? input.length : GRID_SIZE;
  const cells = createEmptyCells(safeWidth, safeHeight);

  const maxY = Math.min(input.length, safeHeight, MAX_GRID_HEIGHT);
  for (let y = 0; y < maxY; y++) {
    const row = input[y];
    if (!Array.isArray(row)) continue;
    const maxX = Math.min(row.length, safeWidth, MAX_GRID_WIDTH);
    for (let x = 0; x < maxX; x++) {
      const raw = row[x];
      const cell = normalizeCell(raw);
      if (cell === "invalid") {
        issues.push(`Ligne ${y + 1}, colonne ${x + 1} : code de perle inconnu « ${String(raw)} » (codes valides : 01 à 40).`);
      } else {
        cells[y][x] = cell;
      }
    }
  }
  return { cells, issues };
}

/** Vérifie qu'une valeur est bien une grille rectangulaire de codes valides (sans lancer d'erreur). */
export function isValidCells(value: unknown): value is Cells {
  return normalizeCells(value).issues.length === 0;
}

/* -------------------------------------------------------------------------- */
/*  Statistiques et légende d'un modèle                                       */
/* -------------------------------------------------------------------------- */

export interface CellsAnalysis {
  beads: number;
  colors: number;
  /** Teintes utilisées, triées dans l'ordre de la palette. */
  usage: PaletteUsage[];
}

export function analyzeCells(cells: Cells): CellsAnalysis {
  const counts = new Map<string, number>();
  let beads = 0;

  for (const row of cells) {
    for (const code of row) {
      if (!code) continue;
      beads += 1;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }

  const usage: PaletteUsage[] = [];
  for (const [code, count] of counts) {
    const color = getBeadColor(code);
    if (color) usage.push({ ...color, count });
  }
  usage.sort((a, b) => paletteIndex(a.code) - paletteIndex(b.code));

  return { beads, colors: usage.length, usage };
}

/** Palette utilisée par une grille, en objets BeadColor uniques (ordre de la palette). */
export function usedBeadColors(cells: Cells, analysis?: CellsAnalysis): BeadColor[] {
  const source = analysis ?? analyzeCells(cells);
  return source.usage.map(({ code, name, hex }) => ({ code, name, hex }));
}

export function isEmptyCells(cells: Cells): boolean {
  return cells.every((row) => row.every((code) => !code));
}
