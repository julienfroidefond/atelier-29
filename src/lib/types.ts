/** Taille de la grille historique et valeur par défaut. */
export const GRID_SIZE = 29;
export const DEFAULT_GRID_SIZE = GRID_SIZE;
/** Bornes des grilles : les modèles peuvent être bien plus grands que 29 × 29. */
export const MIN_GRID_DIMENSION = 1;
export const MAX_GRID_WIDTH = 256;
export const MAX_GRID_HEIGHT = 256;
export const MAX_GRID_CELLS = MAX_GRID_WIDTH * MAX_GRID_HEIGHT;

/** A cell holds a bead palette code (e.g. "10") or null when the peg stays empty. */
export type Cell = string | null;
export type Cells = Cell[][];

export interface BeadColor {
  code: string;
  name: string;
  hex: string;
}

export interface PaletteUsage extends BeadColor {
  count: number;
}

export interface Pattern {
  id: number;
  slug: string;
  name: string;
  description: string;
  tags: string[];
  cells: Cells;
  /** Dimensions déduites de la grille (largeur en colonnes, hauteur en lignes). */
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
}

export interface PatternDraft {
  name: string;
  description: string;
  tags: string[];
  cells: Cells;
}

export interface PatternSummary {
  slug: string;
  name: string;
  description: string;
  tags: string[];
  beads: number;
  colors: number;
  width: number;
  height: number;
  updatedAt: string;
}

export const EMPTY_CELL: Cell = null;
