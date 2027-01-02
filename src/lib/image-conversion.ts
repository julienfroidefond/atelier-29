import { ImageProcessingError } from "./errors";
import { getGridDimensions, isEmptyCells } from "./grid";
import {
  BEAD_PALETTE,
  getBeadColor,
  getBeadLab,
  labDistance,
  perceptualLabDistance,
  rgbToLab,
  type Lab,
} from "./palette";
import { MAX_GRID_CELLS, MAX_GRID_HEIGHT, MAX_GRID_WIDTH, type Cells } from "./types";

/** En dessous de ce canal alpha, un pixel est considéré comme transparent (case vide). */
export const IMAGE_ALPHA_THRESHOLD = 128;
/** Nombre de teintes conservées par défaut : suffisant pour rester lisible en perles. */
export const DEFAULT_MAX_COLORS = 16;
/** Tolérance Lab par défaut pour le détourage du fond. */
export const DEFAULT_BACKGROUND_TOLERANCE = 12;
/** Fond neutre des cases vides dans l'aperçu PNG (pour distinguer le blanc des perles). */
export const PREVIEW_EMPTY_HEX = "#D8D2C6";

export interface RgbaImage {
  width: number;
  height: number;
  /** Octets RGBA (4 par pixel), ligne par ligne. */
  data: Uint8Array;
}

export type ImageFit = "contain" | "cover" | "fill";

export interface ConvertRgbaOptions {
  /** "keep" conserve le fond opaque, "auto" détecte la couleur des bords et la retire, ou "#RRGGBB" retire cette couleur depuis les bords. */
  background?: "keep" | "auto" | string;
  /** Tolérance Lab CIE76 pour le détourage (0 à 50, défaut 12). */
  backgroundTolerance?: number;
  /** Nombre maximal de teintes de perles conservées (1 à 40, défaut 16). */
  maxColors?: number;
  /** Diffusion d'erreur Floyd–Steinberg (défaut false). */
  dithering?: boolean;
  /** Recadre les marges entièrement vides (défaut true). */
  trim?: boolean;
}

export interface ConvertRgbaResult {
  cells: Cells;
  notes: string[];
}

interface PaletteEntry {
  code: string;
  rgb: [number, number, number];
  lab: Lab;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function parseHexColor(value: string): [number, number, number] {
  const clean = value.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) {
    throw new ImageProcessingError(
      `Couleur de fond invalide « ${value} » : utilisez « keep », « auto » ou un code hexadécimal #RRGGBB.`,
    );
  }
  return hexToRgb(clean);
}

const PALETTE_ENTRIES: readonly PaletteEntry[] = BEAD_PALETTE.map((bead) => ({
  code: bead.code,
  rgb: hexToRgb(bead.hex),
  lab: getBeadLab(bead.code)!,
}));

function nearestEntry(target: Lab, entries: readonly PaletteEntry[]): PaletteEntry {
  let best = entries[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const distance = perceptualLabDistance(target, entry.lab);
    if (distance < bestDistance) {
      best = entry;
      bestDistance = distance;
    }
  }
  return best;
}

function labAt(labs: Float32Array, index: number): Lab {
  const offset = index * 3;
  return [labs[offset], labs[offset + 1], labs[offset + 2]];
}

interface BorderSample {
  lab: Lab;
  rgb: [number, number, number];
}

function isExposedOpaque(image: RgbaImage, index: number, x: number, y: number): boolean {
  const { width, height, data } = image;
  if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return true;
  const alphaAt = (i: number) => data[i * 4 + 3] >= IMAGE_ALPHA_THRESHOLD;
  return !alphaAt(index - 1) || !alphaAt(index + 1) || !alphaAt(index - width) || !alphaAt(index + width);
}

/**
 * Détecte la couleur de fond dominante parmi les pixels opaques exposés au bord
 * (bord de la grille ou voisin d'une zone transparente). Renvoie null si les
 * bords sont trop bigarrés pour conclure.
 */
function detectBackground(image: RgbaImage, labs: Float32Array, tolerance: number): [number, number, number] | null {
  const { width, height, data } = image;
  const samples: BorderSample[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (data[index * 4 + 3] < IMAGE_ALPHA_THRESHOLD) continue;
      if (!isExposedOpaque(image, index, x, y)) continue;
      samples.push({
        lab: labAt(labs, index),
        rgb: [data[index * 4], data[index * 4 + 1], data[index * 4 + 2]],
      });
    }
  }
  if (samples.length < 4) return null;

  // Échantillonne au plus ~128 candidats pour borner le coût sur les grandes grilles.
  const tested = samples.length > 128 ? samples.filter((_, index) => index % Math.ceil(samples.length / 128) === 0) : samples;
  let bestMatches: BorderSample[] = [];
  for (const candidate of tested) {
    const matches = samples.filter((sample) => labDistance(sample.lab, candidate.lab) <= tolerance);
    if (matches.length > bestMatches.length) bestMatches = matches;
  }
  if (bestMatches.length / samples.length < 0.5) return null;

  const total = bestMatches.reduce<[number, number, number]>(
    (acc, sample) => [acc[0] + sample.rgb[0], acc[1] + sample.rgb[1], acc[2] + sample.rgb[2]],
    [0, 0, 0],
  );
  return [Math.round(total[0] / bestMatches.length), Math.round(total[1] / bestMatches.length), Math.round(total[2] / bestMatches.length)];
}

function computeRemovedMask(
  image: RgbaImage,
  labs: Float32Array,
  background: string,
  tolerance: number,
  notes: string[],
): Uint8Array {
  const { width, height, data } = image;
  const total = width * height;
  const removed = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let index = 0; index < total; index++) {
    if (data[index * 4 + 3] < IMAGE_ALPHA_THRESHOLD) {
      removed[index] = 1;
      queue[tail++] = index;
    }
  }

  if (background === "keep") return removed;

  let targetRgb: [number, number, number] | null = null;
  if (background === "auto") {
    targetRgb = detectBackground(image, labs, tolerance);
    if (!targetRgb) {
      notes.push("Fond automatique non détecté (bords de plusieurs couleurs) : le fond a été conservé.");
      return removed;
    }
  } else {
    targetRgb = parseHexColor(background);
  }

  const targetLab = rgbToLab(targetRgb);
  const targetHex = rgbToHex(targetRgb);
  const matchesBackground = (index: number) =>
    !removed[index] &&
    data[index * 4 + 3] >= IMAGE_ALPHA_THRESHOLD &&
    labDistance(labAt(labs, index), targetLab) <= tolerance;

  // Amorces : pixels du bord de la grille qui ont la couleur du fond (image pleine).
  for (let x = 0; x < width; x++) {
    for (const index of [x, (height - 1) * width + x]) {
      if (matchesBackground(index)) {
        removed[index] = 1;
        queue[tail++] = index;
      }
    }
  }
  for (let y = 1; y < height - 1; y++) {
    for (const index of [y * width, y * width + width - 1]) {
      if (matchesBackground(index)) {
        removed[index] = 1;
        queue[tail++] = index;
      }
    }
  }

  // Propagation 4-connexe : depuis les zones transparentes et le fond déjà retiré.
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const y = Math.floor(index / width);
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y < height - 1 ? index + width : -1,
    ];
    for (const neighbor of neighbors) {
      if (neighbor < 0 || removed[neighbor]) continue;
      if (matchesBackground(neighbor)) {
        removed[neighbor] = 1;
        queue[tail++] = neighbor;
      }
    }
  }

  if (background === "auto") {
    notes.push(`Fond retiré automatiquement (${targetHex}, tolérance ${tolerance}).`);
  } else {
    notes.push(`Fond ${targetHex} retiré depuis les bords (tolérance ${tolerance}).`);
  }
  return removed;
}

function chooseAllowedPalette(
  image: RgbaImage,
  labs: Float32Array,
  removed: Uint8Array,
  maxColors: number,
  notes: string[],
): readonly PaletteEntry[] {
  if (maxColors >= PALETTE_ENTRIES.length) return PALETTE_ENTRIES;

  const counts = new Int32Array(PALETTE_ENTRIES.length);
  const total = image.width * image.height;
  for (let index = 0; index < total; index++) {
    if (removed[index]) continue;
    const entry = nearestEntry(labAt(labs, index), PALETTE_ENTRIES);
    counts[PALETTE_ENTRIES.indexOf(entry)]++;
  }

  const used = counts.reduce((sum, count) => (count > 0 ? sum + 1 : sum), 0);
  if (used <= maxColors) return PALETTE_ENTRIES;

  const selected = PALETTE_ENTRIES.map((entry, index) => ({ entry, count: counts[index] }))
    .sort((a, b) => b.count - a.count || PALETTE_ENTRIES.indexOf(a.entry) - PALETTE_ENTRIES.indexOf(b.entry))
    .slice(0, maxColors)
    .sort((a, b) => PALETTE_ENTRIES.indexOf(a.entry) - PALETTE_ENTRIES.indexOf(b.entry))
    .map((item) => item.entry);

  notes.push(`Palette réduite à ${selected.length} teintes (${used} détectées avant réduction).`);
  return selected;
}

function quantizeWithoutDithering(
  image: RgbaImage,
  labs: Float32Array,
  removed: Uint8Array,
  allowed: readonly PaletteEntry[],
): Cells {
  const { width, height } = image;
  const cells: Cells = [];
  for (let y = 0; y < height; y++) {
    const row: Cells[number] = [];
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      row.push(removed[index] ? null : nearestEntry(labAt(labs, index), allowed).code);
    }
    cells.push(row);
  }
  return cells;
}

function quantizeWithDithering(
  image: RgbaImage,
  removed: Uint8Array,
  allowed: readonly PaletteEntry[],
): Cells {
  const { width, height, data } = image;
  const total = width * height;
  // Tampon flottant RGB : les erreurs diffusées s'accumulent avant l'arrondi au pixel.
  const buffer = new Float32Array(total * 3);
  for (let index = 0; index < total; index++) {
    buffer[index * 3] = data[index * 4];
    buffer[index * 3 + 1] = data[index * 4 + 1];
    buffer[index * 3 + 2] = data[index * 4 + 2];
  }
  const cells: Cells = Array.from({ length: height }, () => Array.from({ length: width }, () => null));

  const addError = (x: number, y: number, error: [number, number, number], weight: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    if (removed[index]) return;
    buffer[index * 3] += error[0] * weight;
    buffer[index * 3 + 1] += error[1] * weight;
    buffer[index * 3 + 2] += error[2] * weight;
  };

  for (let y = 0; y < height; y++) {
    const leftToRight = y % 2 === 0;
    const direction = leftToRight ? 1 : -1;
    for (let step = 0; step < width; step++) {
      const x = leftToRight ? step : width - 1 - step;
      const index = y * width + x;
      if (removed[index]) continue;

      const r = Math.min(255, Math.max(0, buffer[index * 3]));
      const g = Math.min(255, Math.max(0, buffer[index * 3 + 1]));
      const b = Math.min(255, Math.max(0, buffer[index * 3 + 2]));
      const entry = nearestEntry(rgbToLab([r, g, b]), allowed);
      cells[y][x] = entry.code;

      const error: [number, number, number] = [r - entry.rgb[0], g - entry.rgb[1], b - entry.rgb[2]];
      addError(x + direction, y, error, 7 / 16);
      addError(x - direction, y + 1, error, 3 / 16);
      addError(x, y + 1, error, 5 / 16);
      addError(x + direction, y + 1, error, 1 / 16);
    }
  }
  return cells;
}

/** Retire les rangées et colonnes entièrement vides autour de la grille. */
export function trimEmptyEdges(cells: Cells): Cells {
  if (cells.length === 0) return cells;
  const height = cells.length;
  const width = Math.max(...cells.map((row) => row.length));
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < cells[y].length; x++) {
      if (!cells[y][x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0 || maxY < 0) return cells;
  return cells.slice(minY, maxY + 1).map((row) => row.slice(minX, maxX + 1));
}

/**
 * Convertit une image RGBA (déjà redimensionnée à la taille de la grille) en
 * cellules de perles : transparence, détourage optionnel du fond, quantification
 * vers les 40 teintes (distance Lab), réduction éventuelle du nombre de teintes,
 * dithering Floyd–Steinberg et recadrage des marges vides.
 */
export function convertRgbaToCells(image: RgbaImage, options: ConvertRgbaOptions = {}): ConvertRgbaResult {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new ImageProcessingError("Dimensions d'image invalides.");
  }
  if (width > MAX_GRID_WIDTH || height > MAX_GRID_HEIGHT || width * height > MAX_GRID_CELLS) {
    throw new ImageProcessingError(
      `L'image dépasse les limites d'une grille (${MAX_GRID_WIDTH} × ${MAX_GRID_HEIGHT} cellules, ${MAX_GRID_CELLS} au total).`,
    );
  }
  if (data.length < width * height * 4) {
    throw new ImageProcessingError("Tampon de pixels incomplet : impossible de convertir l'image.");
  }

  const tolerance = Math.min(50, Math.max(0, options.backgroundTolerance ?? DEFAULT_BACKGROUND_TOLERANCE));
  const maxColors = Math.min(
    BEAD_PALETTE.length,
    Math.max(1, Math.trunc(options.maxColors ?? DEFAULT_MAX_COLORS)),
  );
  const rawBackground = (options.background ?? "keep").trim();
  const lowered = rawBackground.toLowerCase();
  const background = lowered === "keep" || lowered === "auto" ? lowered : rawBackground;
  if (background !== "keep" && background !== "auto") parseHexColor(background);
  const notes: string[] = [];

  const total = width * height;
  const labs = new Float32Array(total * 3);
  for (let index = 0; index < total; index++) {
    if (data[index * 4 + 3] < IMAGE_ALPHA_THRESHOLD) continue;
    const lab = rgbToLab([data[index * 4], data[index * 4 + 1], data[index * 4 + 2]]);
    labs[index * 3] = lab[0];
    labs[index * 3 + 1] = lab[1];
    labs[index * 3 + 2] = lab[2];
  }

  const removed = computeRemovedMask(image, labs, background, tolerance, notes);
  const allowed = chooseAllowedPalette(image, labs, removed, maxColors, notes);
  const cells = options.dithering
    ? quantizeWithDithering(image, removed, allowed)
    : quantizeWithoutDithering(image, labs, removed, allowed);

  if (isEmptyCells(cells)) {
    throw new ImageProcessingError(
      "La conversion ne contient aucune perle : l'image est vide ou entièrement retirée par le détourage. Essayez background: \"keep\" ou vérifiez l'image.",
    );
  }

  let result = cells;
  if (options.trim !== false) {
    const before = getGridDimensions(cells);
    result = trimEmptyEdges(cells);
    const after = getGridDimensions(result);
    if (before.width !== after.width || before.height !== after.height) {
      notes.push(`Marges vides recadrées : ${before.width} × ${before.height} → ${after.width} × ${after.height}.`);
    }
  }

  return { cells: result, notes };
}

/** Dimensions maximales d'un aperçu PNG (plafond mémoire/CPU). */
export const MAX_PREVIEW_DIMENSION = 1024;

/** Échelle d'aperçu raisonnable : au plus 1024 px de côté, 16 px par perle au maximum. */
export function choosePreviewScale(width: number, height: number, maxDimension = MAX_PREVIEW_DIMENSION): number {
  const largest = Math.max(1, width, height);
  return Math.min(16, Math.max(1, Math.floor(maxDimension / largest)));
}

/**
 * Borne une échelle explicite pour que l'aperçu ne dépasse jamais
 * MAX_PREVIEW_DIMENSION pixels de côté (une grille 256 × 256 à l'échelle 32
 * allouerait sinon ~268 Mo de RGBA).
 */
export function clampPreviewScale(
  width: number,
  height: number,
  scale: number,
  maxDimension = MAX_PREVIEW_DIMENSION,
): number {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const widthCap = Math.max(1, Math.floor(maxDimension / safeWidth));
  const heightCap = Math.max(1, Math.floor(maxDimension / safeHeight));
  return Math.min(32, Math.max(1, Math.trunc(scale)), widthCap, heightCap);
}

/**
 * Rend les cellules en un tampon RGBA opaque (cases vides sur fond neutre)
 * pour l'aperçu PNG renvoyé aux agents.
 */
export function renderCellsRgba(cells: Cells, scale: number, emptyHex: string = PREVIEW_EMPTY_HEX): RgbaImage {
  const { width, height } = getGridDimensions(cells);
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const safeScale = clampPreviewScale(safeWidth, safeHeight, scale);
  const outWidth = safeWidth * safeScale;
  const outHeight = safeHeight * safeScale;
  const data = new Uint8Array(outWidth * outHeight * 4);
  const emptyRgb = parseHexColor(emptyHex);

  const fillRect = (x: number, y: number, rgb: [number, number, number]) => {
    const startX = x * safeScale;
    const startY = y * safeScale;
    for (let py = startY; py < startY + safeScale; py++) {
      for (let px = startX; px < startX + safeScale; px++) {
        const offset = (py * outWidth + px) * 4;
        data[offset] = rgb[0];
        data[offset + 1] = rgb[1];
        data[offset + 2] = rgb[2];
        data[offset + 3] = 255;
      }
    }
  };

  for (let y = 0; y < safeHeight; y++) {
    for (let x = 0; x < safeWidth; x++) {
      const color = getBeadColor(cells[y]?.[x] ?? "");
      fillRect(x, y, color ? hexToRgb(color.hex) : emptyRgb);
    }
  }
  return { width: outWidth, height: outHeight, data };
}
