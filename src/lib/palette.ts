import type { BeadColor } from "./types";

/**
 * La palette de l'atelier : 40 teintes de perles à repasser.
 * Les codes à deux chiffres sont ceux affichés dans les grilles de pose.
 */
export const BEAD_PALETTE: readonly BeadColor[] = [
  { code: "01", name: "Blanc", hex: "#F8F5EE" },
  { code: "02", name: "Ivoire", hex: "#F0E4CB" },
  { code: "03", name: "Sable", hex: "#E6CEA0" },
  { code: "04", name: "Moutarde", hex: "#DDA62F" },
  { code: "05", name: "Jaune citron", hex: "#F5D547" },
  { code: "06", name: "Jaune pâle", hex: "#F9E99B" },
  { code: "07", name: "Orange", hex: "#F08B2E" },
  { code: "08", name: "Orange brûlé", hex: "#D8622C" },
  { code: "09", name: "Rouge corail", hex: "#E9513B" },
  { code: "10", name: "Rouge vermillon", hex: "#D63A2E" },
  { code: "11", name: "Rouge foncé", hex: "#A9232B" },
  { code: "12", name: "Bordeaux", hex: "#78203A" },
  { code: "13", name: "Rose pâle", hex: "#F7BCCB" },
  { code: "14", name: "Rose bonbon", hex: "#EE80A6" },
  { code: "15", name: "Fuchsia", hex: "#D63F88" },
  { code: "16", name: "Magenta foncé", hex: "#A52B6B" },
  { code: "17", name: "Pêche", hex: "#F5B38E" },
  { code: "18", name: "Chair clair", hex: "#F2C7A7" },
  { code: "19", name: "Chair", hex: "#D99B73" },
  { code: "20", name: "Terracotta", hex: "#B85B3D" },
  { code: "21", name: "Brun clair", hex: "#A97A53" },
  { code: "22", name: "Brun", hex: "#7C5238" },
  { code: "23", name: "Brun foncé", hex: "#563827" },
  { code: "24", name: "Noir", hex: "#1F1C19" },
  { code: "25", name: "Gris clair", hex: "#CBC6BD" },
  { code: "26", name: "Gris moyen", hex: "#8F8C86" },
  { code: "27", name: "Gris foncé", hex: "#57565B" },
  { code: "28", name: "Vert pastel", hex: "#B9DEB1" },
  { code: "29", name: "Vert menthe", hex: "#7DC9A1" },
  { code: "30", name: "Vert prairie", hex: "#50AF5C" },
  { code: "31", name: "Vert forêt", hex: "#2F7E50" },
  { code: "32", name: "Vert sapin", hex: "#1F5A41" },
  { code: "33", name: "Bleu ciel", hex: "#8CC8EB" },
  { code: "34", name: "Bleu roi", hex: "#4078CA" },
  { code: "35", name: "Bleu marine", hex: "#25457F" },
  { code: "36", name: "Turquoise", hex: "#40B9B1" },
  { code: "37", name: "Lilas", hex: "#B8A7DB" },
  { code: "38", name: "Violet", hex: "#7D5CB1" },
  { code: "39", name: "Olive", hex: "#8C9A3C" },
  { code: "40", name: "Bleu pétrole", hex: "#2E6C7D" },
] as const;

const BY_CODE = new Map(BEAD_PALETTE.map((color) => [color.code, color]));
const BY_HEX = new Map(BEAD_PALETTE.map((color) => [color.hex.toUpperCase(), color]));
const ORDER = new Map(BEAD_PALETTE.map((color, index) => [color.code, index]));

export function getBeadColor(code: string): BeadColor | undefined {
  return BY_CODE.get(code);
}

export function paletteIndex(code: string): number {
  return ORDER.get(code) ?? Number.MAX_SAFE_INTEGER;
}

/** Accepte "10", "9", " 09 " et renvoie le code canonique, ou null. */
export function normalizeBeadCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{1,2}$/.test(trimmed)) {
    const padded = trimmed.padStart(2, "0");
    return BY_CODE.has(padded) ? padded : null;
  }
  return BY_CODE.has(trimmed) ? trimmed : null;
}

export function isHexColor(value: string): boolean {
  return /^#?[0-9a-fA-F]{6}$/.test(value.trim());
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export type Lab = readonly [number, number, number];

export function rgbToLab([r, g, b]: [number, number, number]): Lab {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const R = linear(r);
  const G = linear(g);
  const B = linear(b);
  // sRGB D65 -> XYZ
  const x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
  const y = R * 0.2126729 + G * 0.7151522 + B * 0.072175;
  const z = (R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labDistance(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Distance perceptuelle CIEDE2000 : plus fidèle que CIE76 pour départager des
 * teintes proches (un brun très sombre reste brun plutôt que noir, un rouge
 * sombre ne bascule plus au moindre bruit JPEG).
 */
export function perceptualLabDistance(a: Lab, b: Lab): number {
  const [l1, a1, b1] = a;
  const [l2, a2, b2] = b;
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar = (c1 + c2) / 2;
  const cBar7 = cBar ** 7;
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + 25 ** 7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);
  const h1p = (Math.atan2(b1, a1p) * deg + 360) % 360;
  const h2p = (Math.atan2(b2, a2p) * deg + 360) % 360;

  const dLp = l2 - l1;
  const dCp = c2p - c1p;
  let dhp = 0;
  if (c1p * c2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp / 2) * rad);

  const lBar = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBarP = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hBarP = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hBarP = (h1p + h2p + 360) / 2;
    else hBarP = (h1p + h2p - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos((hBarP - 30) * rad) +
    0.24 * Math.cos(2 * hBarP * rad) +
    0.32 * Math.cos((3 * hBarP + 6) * rad) -
    0.2 * Math.cos((4 * hBarP - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hBarP - 275) / 25) ** 2));
  const cBarP7 = cBarP ** 7;
  const rc = 2 * Math.sqrt(cBarP7 / (cBarP7 + 25 ** 7));
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -Math.sin(2 * dTheta * rad) * rc;

  const termL = dLp / sl;
  const termC = dCp / sc;
  const termH = dHp / sh;
  return Math.sqrt(termL ** 2 + termC ** 2 + termH ** 2 + rt * termC * termH);
}

const BEAD_LABS = new Map<string, Lab>();
for (const color of BEAD_PALETTE) {
  BEAD_LABS.set(color.code, rgbToLab(hexToRgb(color.hex)));
}

/** Coordonnées Lab d'une teinte de la palette (précalculées). */
export function getBeadLab(code: string): Lab | undefined {
  return BEAD_LABS.get(code);
}

export interface NearestColor {
  color: BeadColor;
  /** true quand le hex demandé est exactement une teinte de la palette */
  exact: boolean;
  /** Distance perceptuelle (CIEDE2000) entre la demande et la teinte retenue */
  distance: number;
}

/**
 * Rapproche une couleur Lab de la teinte de perle la plus proche (distance
 * perceptuelle CIEDE2000), éventuellement restreinte à une sous-palette de codes.
 */
export function nearestBeadFromLab(target: Lab, codes?: readonly string[]): NearestColor | null {
  const candidates = codes ? codes.map((code) => BY_CODE.get(code)).filter((color): color is BeadColor => Boolean(color)) : BEAD_PALETTE;
  if (candidates.length === 0) return null;

  let best: BeadColor = candidates[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const color of candidates) {
    const lab = BEAD_LABS.get(color.code);
    if (!lab) continue;
    const distance = perceptualLabDistance(target, lab);
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }
  return { color: best, exact: bestDistance === 0, distance: bestDistance };
}

/**
 * Rapproche une couleur hexadécimale de la teinte de perle la plus proche
 * (distance dans l'espace Lab, plus fidèle à l'œil qu'une distance RGB).
 */
export function nearestBeadColor(hex: string): NearestColor | null {
  if (!isHexColor(hex)) return null;
  const normalized = `#${hex.replace("#", "").toUpperCase()}`;
  const exact = BY_HEX.get(normalized);
  if (exact) return { color: exact, exact: true, distance: 0 };
  const match = nearestBeadFromLab(rgbToLab(hexToRgb(normalized)));
  return match ? { ...match, exact: false } : null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Texte lisible (encre ou blanc cassé) sur un fond de perle. */
export function contrastText(hex: string): "#1C1A17" | "#FBF8F1" {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42 ? "#1C1A17" : "#FBF8F1";
}
