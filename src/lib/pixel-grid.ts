import type { ImageFit, RgbaImage } from "./image-conversion";
import { perceptualLabDistance, rgbToLab, type Lab } from "./palette";

/** En dessous de ce ratio, la ligne ne sépare pas assez deux pixels voisins. */
const LINE_SCORE_THRESHOLD = 0.25;
/** Une ligne de grille assombrit le pixel d'au moins 18 % par rapport à ses voisins. */
const LINE_DARKEN_RATIO = 0.82;
/** En dessous de cette luminance, comparer les couleurs n'a plus de sens (noir). */
const LINE_MIN_BASE_LUMINANCE = 25;
/** Largeur minimale d'une case logique en pixels source. */
const MIN_CELL_STEP = 4;
/** Une grille pixel art au-delà de cette taille n'est pas analysée. */
const MAX_GRID_SIDE = 512;
/** Les images majoritairement transparentes ne passent pas par la détection. */
const MIN_OPAQUE_RATIO = 0.9;
/** En deçà de cet écart perceptuel, deux cases sont la même couleur (bruit JPEG). */
const CELL_COLOR_MERGE_DISTANCE = 3;
/** Au-delà, l'analyse de grille coûterait trop de mémoire pour un résultat improbable. */
const MAX_ANALYSIS_SIDE = MAX_GRID_SIDE * MIN_CELL_STEP;
const MAX_ANALYSIS_PIXELS = 4_200_000;

/** Indique si l'image source est assez petite pour tenter la détection de grille. */
export function canAnalyzePixelGrid(width: number, height: number): boolean {
  return (
    width >= MIN_CELL_STEP * 4 &&
    height >= MIN_CELL_STEP * 4 &&
    width <= MAX_ANALYSIS_SIDE &&
    height <= MAX_ANALYSIS_SIDE &&
    width * height <= MAX_ANALYSIS_PIXELS
  );
}

export interface DetectedPixelGrid {
  /** Image logique reconstituée : une couleur par case, sans les lignes de grille. */
  image: RgbaImage;
  columns: number;
  rows: number;
}

interface GridAxis {
  /** Position (sous-pixel) de la première ligne de grille détectée. */
  firstBoundary: number;
  step: number;
  count: number;
}

/**
 * Calcule, pour chaque colonne (ou ligne), la proportion de pixels qui sont
 * nettement plus sombres que leurs voisins à ±2 px : signature d'une ligne de
 * grille régulière superposée à l'image.
 */
function lineProfile(image: RgbaImage, axis: "x" | "y"): Float32Array {
  const { width, height, data } = image;
  const lum = new Float32Array(width * height);
  for (let index = 0; index < lum.length; index++) {
    const offset = index * 4;
    lum[index] = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
  }

  if (axis === "x") {
    const profile = new Float32Array(width);
    for (let x = 2; x < width - 2; x++) {
      let hits = 0;
      let tested = 0;
      for (let y = 0; y < height; y++) {
        const row = y * width;
        const base = Math.min(lum[row + x - 2], lum[row + x + 2]);
        if (base < LINE_MIN_BASE_LUMINANCE) continue;
        tested++;
        if (lum[row + x] < base * LINE_DARKEN_RATIO) hits++;
      }
      profile[x] = tested > 0 ? hits / tested : 0;
    }
    return profile;
  }

  const profile = new Float32Array(height);
  for (let y = 2; y < height - 2; y++) {
    let hits = 0;
    let tested = 0;
    for (let x = 0; x < width; x++) {
      const base = Math.min(lum[(y - 2) * width + x], lum[(y + 2) * width + x]);
      if (base < LINE_MIN_BASE_LUMINANCE) continue;
      tested++;
      if (lum[y * width + x] < base * LINE_DARKEN_RATIO) hits++;
    }
    profile[y] = tested > 0 ? hits / tested : 0;
  }
  return profile;
}

/**
 * Ajuste une suite régulière de lignes de grille sur le profil. Renvoie null
 * si les lignes ne sont pas assez nombreuses ou pas régulières.
 */
function fitGridAxis(profile: Float32Array): GridAxis | null {
  const rawPeaks: number[] = [];
  for (let i = 1; i < profile.length - 1; i++) {
    if (
      profile[i] >= LINE_SCORE_THRESHOLD &&
      profile[i] >= profile[i - 1] &&
      profile[i] >= profile[i + 1]
    ) {
      rawPeaks.push(i);
    }
  }
  if (rawPeaks.length < 3) return null;

  // Fusionne les pics distants de 2 px ou moins (lignes épaisses d'1 à 2 px).
  const peaks: { position: number; score: number }[] = [];
  for (const position of rawPeaks) {
    const last = peaks[peaks.length - 1];
    if (last && position - last.position <= 2) {
      if (profile[position] > last.score) {
        last.position = position;
        last.score = profile[position];
      }
      continue;
    }
    peaks.push({ position, score: profile[position] });
  }
  if (peaks.length < 3) return null;

  // Régression linéaire position ≈ firstBoundary + index × step.
  const count = peaks.length;
  let sumIndex = 0;
  let sumPosition = 0;
  for (let i = 0; i < count; i++) {
    sumIndex += i;
    sumPosition += peaks[i].position;
  }
  const meanIndex = sumIndex / count;
  const meanPosition = sumPosition / count;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < count; i++) {
    numerator += (i - meanIndex) * (peaks[i].position - meanPosition);
    denominator += (i - meanIndex) ** 2;
  }
  if (denominator === 0) return null;
  const step = numerator / denominator;
  if (!(step >= MIN_CELL_STEP)) return null;
  const firstBoundary = meanPosition - step * meanIndex;

  // Toutes les lignes détectées doivent suivre la même maille régulière.
  const residualTolerance = Math.max(1.5, step * 0.15);
  for (let i = 0; i < count; i++) {
    if (Math.abs(peaks[i].position - (firstBoundary + step * i)) > residualTolerance) {
      return null;
    }
  }

  const cells = peaks.length + 1;
  if (cells < 4 || cells > MAX_GRID_SIDE) return null;
  return { firstBoundary, step, count: cells };
}

function isMostlyOpaque(image: RgbaImage): boolean {
  const total = image.width * image.height;
  let opaque = 0;
  for (let index = 0; index < total; index++) {
    if (image.data[index * 4 + 3] >= 128) opaque++;
  }
  return opaque / total >= MIN_OPAQUE_RATIO;
}

/**
 * Détecte une grille de pixel art (cases régulières séparées par de fines
 * lignes) et reconstitue une image logique d'une couleur par case en
 * échantillonnant le centre des cases, à l'écart des lignes.
 */
export function detectPixelGrid(image: RgbaImage): DetectedPixelGrid | null {
  const { width, height, data } = image;
  if (!canAnalyzePixelGrid(width, height)) return null;
  if (!isMostlyOpaque(image)) return null;

  const xAxis = fitGridAxis(lineProfile(image, "x"));
  const yAxis = fitGridAxis(lineProfile(image, "y"));
  if (!xAxis || !yAxis) return null;

  const { count: columns, step: stepX, firstBoundary: firstX } = xAxis;
  const { count: rows, step: stepY, firstBoundary: firstY } = yAxis;
  const originX = firstX - stepX;
  const originY = firstY - stepY;
  const out = new Uint8Array(columns * rows * 4);

  for (let row = 0; row < rows; row++) {
    const cellY0 = originY + row * stepY;
    const yStart = Math.max(0, Math.floor(cellY0 + stepY * 0.28));
    const yEnd = Math.min(height, Math.ceil(cellY0 + stepY * 0.72));
    for (let col = 0; col < columns; col++) {
      const cellX0 = originX + col * stepX;
      const xStart = Math.max(0, Math.floor(cellX0 + stepX * 0.28));
      const xEnd = Math.min(width, Math.ceil(cellX0 + stepX * 0.72));

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let samples = 0;
      for (let y = yStart; y < yEnd; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const offset = (y * width + x) * 4;
          sumR += data[offset];
          sumG += data[offset + 1];
          sumB += data[offset + 2];
          sumA += data[offset + 3];
          samples++;
        }
      }
      if (samples === 0) {
        // Case partiellement hors cadre : prélève le pixel le plus proche du centre.
        const fallbackX = Math.min(width - 1, Math.max(0, Math.floor(cellX0 + stepX / 2)));
        const fallbackY = Math.min(height - 1, Math.max(0, Math.floor(cellY0 + stepY / 2)));
        const offset = (fallbackY * width + fallbackX) * 4;
        sumR = data[offset];
        sumG = data[offset + 1];
        sumB = data[offset + 2];
        sumA = data[offset + 3];
        samples = 1;
      }
      const target = (row * columns + col) * 4;
      out[target] = Math.round(sumR / samples);
      out[target + 1] = Math.round(sumG / samples);
      out[target + 2] = Math.round(sumB / samples);
      out[target + 3] = Math.round(sumA / samples);
    }
  }

  // Lisse le bruit JPEG : les cases d'une même couleur d'origine sont
  // ramenées à leur moyenne, pour que la quantification vers la palette ne
  // bascule pas d'une teinte voisine à l'autre pour un écart d'un octet.
  interface CellCluster {
    sumR: number;
    sumG: number;
    sumB: number;
    count: number;
    lab: Lab;
  }
  const clusters: CellCluster[] = [];
  const cellCluster = new Int32Array(columns * rows).fill(-1);
  for (let cell = 0; cell < columns * rows; cell++) {
    const offset = cell * 4;
    if (out[offset + 3] < 128) continue;
    const lab = rgbToLab([out[offset], out[offset + 1], out[offset + 2]]);
    let best = -1;
    let bestDistance = CELL_COLOR_MERGE_DISTANCE;
    for (let index = 0; index < clusters.length; index++) {
      const distance = perceptualLabDistance(lab, clusters[index].lab);
      if (distance <= bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
    if (best < 0) {
      best = clusters.length;
      clusters.push({ sumR: out[offset], sumG: out[offset + 1], sumB: out[offset + 2], count: 1, lab });
    } else {
      const cluster = clusters[best];
      cluster.sumR += out[offset];
      cluster.sumG += out[offset + 1];
      cluster.sumB += out[offset + 2];
      cluster.count++;
      cluster.lab = rgbToLab([
        Math.round(cluster.sumR / cluster.count),
        Math.round(cluster.sumG / cluster.count),
        Math.round(cluster.sumB / cluster.count),
      ]);
    }
    cellCluster[cell] = best;
  }
  for (let cell = 0; cell < columns * rows; cell++) {
    const index = cellCluster[cell];
    if (index < 0) continue;
    const cluster = clusters[index];
    const offset = cell * 4;
    out[offset] = Math.round(cluster.sumR / cluster.count);
    out[offset + 1] = Math.round(cluster.sumG / cluster.count);
    out[offset + 2] = Math.round(cluster.sumB / cluster.count);
  }

  return {
    image: { width: columns, height: rows, data: out },
    columns,
    rows,
  };
}

/**
 * Redimensionne une image RGBA sans interpolation (plus proche voisin) : adapté
 * au pixel art pour ne jamais fabriquer de couleurs intermédiaires entre deux
 * cases. Reproduit les modes contain, cover et fill de sharp.
 */
export function resizeRgbaNearest(
  image: RgbaImage,
  targetWidth: number,
  targetHeight: number,
  fit: ImageFit,
): RgbaImage {
  const { width: sourceWidth, height: sourceHeight, data: source } = image;
  const out = new Uint8Array(targetWidth * targetHeight * 4);

  const copyPixel = (targetX: number, targetY: number, sourceX: number, sourceY: number) => {
    const from = (sourceY * sourceWidth + sourceX) * 4;
    const to = (targetY * targetWidth + targetX) * 4;
    out[to] = source[from];
    out[to + 1] = source[from + 1];
    out[to + 2] = source[from + 2];
    out[to + 3] = source[from + 3];
  };

  if (fit === "contain") {
    const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const contentWidth = Math.min(targetWidth, Math.max(1, Math.round(sourceWidth * scale)));
    const contentHeight = Math.min(targetHeight, Math.max(1, Math.round(sourceHeight * scale)));
    const offsetX = Math.floor((targetWidth - contentWidth) / 2);
    const offsetY = Math.floor((targetHeight - contentHeight) / 2);
    for (let y = 0; y < contentHeight; y++) {
      const sourceY = Math.min(sourceHeight - 1, Math.floor(((y + 0.5) * sourceHeight) / contentHeight));
      for (let x = 0; x < contentWidth; x++) {
        const sourceX = Math.min(sourceWidth - 1, Math.floor(((x + 0.5) * sourceWidth) / contentWidth));
        copyPixel(offsetX + x, offsetY + y, sourceX, sourceY);
      }
    }
    return { width: targetWidth, height: targetHeight, data: out };
  }

  if (fit === "cover") {
    const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const scaledWidth = Math.max(targetWidth, Math.round(sourceWidth * scale));
    const scaledHeight = Math.max(targetHeight, Math.round(sourceHeight * scale));
    const offsetX = Math.floor((scaledWidth - targetWidth) / 2);
    const offsetY = Math.floor((scaledHeight - targetHeight) / 2);
    for (let y = 0; y < targetHeight; y++) {
      const sourceY = Math.min(
        sourceHeight - 1,
        Math.max(0, Math.floor(((offsetY + y + 0.5) * sourceHeight) / scaledHeight)),
      );
      for (let x = 0; x < targetWidth; x++) {
        const sourceX = Math.min(
          sourceWidth - 1,
          Math.max(0, Math.floor(((offsetX + x + 0.5) * sourceWidth) / scaledWidth)),
        );
        copyPixel(x, y, sourceX, sourceY);
      }
    }
    return { width: targetWidth, height: targetHeight, data: out };
  }

  // fill : étire l'image sur toute la grille.
  for (let y = 0; y < targetHeight; y++) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor(((y + 0.5) * sourceHeight) / targetHeight));
    for (let x = 0; x < targetWidth; x++) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor(((x + 0.5) * sourceWidth) / targetWidth));
      copyPixel(x, y, sourceX, sourceY);
    }
  }
  return { width: targetWidth, height: targetHeight, data: out };
}
