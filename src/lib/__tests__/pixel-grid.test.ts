import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { convertImageBuffer, decodeImageBuffer } from "../image-pipeline";
import type { RgbaImage } from "../image-conversion";
import { detectPixelGrid, resizeRgbaNearest } from "../pixel-grid";

type Rgb = [number, number, number];

const COLORS = {
  white: [255, 255, 255] as Rgb,
  black: [0, 0, 0] as Rgb,
  brown: [47, 19, 8] as Rgb,
  skin: [250, 225, 184] as Rgb,
  red: [166, 19, 12] as Rgb,
  yellow: [253, 235, 61] as Rgb,
  gray: [86, 85, 83] as Rgb,
};

const INNER_PATTERN: (keyof typeof COLORS)[][] = [
  ["black", "black", "black", "black", "black", "black", "black", "black"],
  ["black", "brown", "brown", "brown", "brown", "brown", "brown", "black"],
  ["black", "brown", "brown", "brown", "brown", "brown", "brown", "black"],
  ["black", "skin", "skin", "skin", "skin", "skin", "skin", "black"],
  ["black", "skin", "red", "red", "yellow", "yellow", "skin", "black"],
  ["black", "skin", "skin", "skin", "skin", "skin", "skin", "black"],
  ["black", "gray", "gray", "gray", "gray", "gray", "gray", "black"],
  ["black", "black", "black", "black", "black", "black", "black", "black"],
];

const CODE_BY_COLOR: Record<keyof typeof COLORS, string> = {
  white: "01",
  black: "24",
  brown: "23",
  skin: "03",
  red: "11",
  yellow: "05",
  gray: "27",
};

const PATTERN_CODES = Array.from({ length: 12 }, (_, y) =>
  Array.from({ length: 12 }, (_, x) => {
    if (x < 2 || x >= 10 || y < 2 || y >= 10) return "01";
    return CODE_BY_COLOR[INNER_PATTERN[y - 2][x - 2]];
  }).join(""),
);

const LOGICAL_COLS = 12;
const LOGICAL_ROWS = 12;
const CELL = 10;

/** Construit un pixel art logique 12 × 12 avec un quadrillage gris d'1 px. */
function buildPixelArt(): RgbaImage {
  const width = LOGICAL_COLS * CELL;
  const height = LOGICAL_ROWS * CELL;
  const data = new Uint8Array(width * height * 4);
  const logical = (x: number, y: number): Rgb => {
    if (x < 2 || x >= LOGICAL_COLS - 2 || y < 2 || y >= LOGICAL_ROWS - 2) return COLORS.white;
    return COLORS[INNER_PATTERN[y - 2][x - 2]];
  };
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const onVerticalLine = px > 0 && px % CELL === 0;
      const onHorizontalLine = py > 0 && py % CELL === 0;
      const rgb: Rgb = onVerticalLine || onHorizontalLine ? [158, 158, 158] : logical(Math.floor(px / CELL), Math.floor(py / CELL));
      const offset = (py * width + px) * 4;
      data[offset] = rgb[0];
      data[offset + 1] = rgb[1];
      data[offset + 2] = rgb[2];
      data[offset + 3] = 255;
    }
  }
  return { width, height, data };
}

async function buildPixelArtJpeg(): Promise<Buffer> {
  const image = buildPixelArt();
  return sharp(Buffer.from(image.data), { raw: { width: image.width, height: image.height, channels: 4 } })
    .removeAlpha()
    .jpeg({ quality: 88 })
    .toBuffer();
}

describe("détection de grille pixel art", () => {
  it("reconstitue une image logique propre sans quadrillage ni bruit", () => {
    const detected = detectPixelGrid(buildPixelArt());
    expect(detected).not.toBeNull();
    expect(detected!.columns).toBe(LOGICAL_COLS);
    expect(detected!.rows).toBe(LOGICAL_ROWS);

    const expected: Rgb[] = [];
    for (let y = 0; y < LOGICAL_ROWS; y++) {
      for (let x = 0; x < LOGICAL_COLS; x++) {
        if (x < 2 || x >= LOGICAL_COLS - 2 || y < 2 || y >= LOGICAL_ROWS - 2) expected.push(COLORS.white);
        else expected.push(COLORS[INNER_PATTERN[y - 2][x - 2]]);
      }
    }
    for (let index = 0; index < expected.length; index++) {
      const offset = index * 4;
      expect([detected!.image.data[offset], detected!.image.data[offset + 1], detected!.image.data[offset + 2]]).toEqual(
        expected[index],
      );
    }
    // Les cases d'une même couleur sont ramenées à une seule teinte.
    const unique = new Set<string>();
    for (let index = 0; index < LOGICAL_COLS * LOGICAL_ROWS; index++) {
      const offset = index * 4;
      unique.add(`${detected!.image.data[offset]},${detected!.image.data[offset + 1]},${detected!.image.data[offset + 2]}`);
    }
    expect(unique.size).toBe(7);
  });

  it("fusionne les variations de ±1 dues à la compression JPEG", () => {
    const image = buildPixelArt();
    for (let index = 0; index < image.width * image.height; index++) {
      const delta = index % 3 === 0 ? 1 : -1;
      for (let channel = 0; channel < 3; channel++) {
        image.data[index * 4 + channel] = Math.min(255, Math.max(0, image.data[index * 4 + channel] + delta));
      }
    }
    const detected = detectPixelGrid(image);
    expect(detected).not.toBeNull();
    expect(detected!.columns).toBe(LOGICAL_COLS);
    expect(detected!.rows).toBe(LOGICAL_ROWS);
    const unique = new Set<string>();
    for (let index = 0; index < LOGICAL_COLS * LOGICAL_ROWS; index++) {
      const offset = index * 4;
      unique.add(`${detected!.image.data[offset]},${detected!.image.data[offset + 1]},${detected!.image.data[offset + 2]}`);
    }
    expect(unique.size).toBe(7);
  });

  it("ne détecte pas de grille sur une image unie, bruitée ou transparente", () => {
    const solid: RgbaImage = {
      width: 120,
      height: 120,
      data: new Uint8Array(120 * 120 * 4).fill(180),
    };
    for (let index = 3; index < solid.data.length; index += 4) solid.data[index] = 255;
    expect(detectPixelGrid(solid)).toBeNull();

    const noisy: RgbaImage = {
      width: 120,
      height: 120,
      data: new Uint8Array(120 * 120 * 4),
    };
    let seed = 42;
    for (let index = 0; index < noisy.width * noisy.height; index++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const value = seed % 256;
      noisy.data[index * 4] = value;
      noisy.data[index * 4 + 1] = value;
      noisy.data[index * 4 + 2] = value;
      noisy.data[index * 4 + 3] = 255;
    }
    expect(detectPixelGrid(noisy)).toBeNull();

    const transparent = buildPixelArt();
    for (let index = 0; index < transparent.width * transparent.height; index++) {
      if (index % 2 === 0) transparent.data[index * 4 + 3] = 0;
    }
    expect(detectPixelGrid(transparent)).toBeNull();
  });
});

describe("rééchantillonnage au plus proche voisin", () => {
  it("respecte les modes contain, cover et fill sans mélanger les couleurs", () => {
    const image: RgbaImage = {
      width: 2,
      height: 2,
      data: new Uint8Array([
        255, 0, 0, 255, 0, 255, 0, 255,
        0, 0, 255, 255, 255, 255, 0, 255,
      ]),
    };
    const contain = resizeRgbaNearest(image, 6, 4, "contain");
    expect(contain.width).toBe(6);
    expect(contain.height).toBe(4);
    expect(contain.data[3]).toBe(0);
    expect([contain.data[(1 * 6 + 2) * 4], contain.data[(1 * 6 + 2) * 4 + 1], contain.data[(1 * 6 + 2) * 4 + 2]]).toEqual([255, 0, 0]);

    const cover = resizeRgbaNearest(image, 4, 4, "cover");
    expect(cover.data[3]).toBe(255);
    const fill = resizeRgbaNearest(image, 4, 4, "fill");
    expect(fill.data[3]).toBe(255);
    for (let index = 0; index < 16; index++) {
      const offset = index * 4;
      expect(fill.data[offset + 3]).toBe(255);
    }
  });
});

describe("import d'un pixel art quadrillé", () => {
  it("échantillonne les cases et retrouve les perles basiques sans halo", async () => {
    const jpeg = await buildPixelArtJpeg();
    const decoded = await decodeImageBuffer(jpeg, { width: LOGICAL_COLS });
    expect(decoded.notes.some((note) => note.includes("Grille pixel art détectée (12 × 12)"))).toBe(true);
    expect(decoded.image.width).toBe(LOGICAL_COLS);
    expect(decoded.image.height).toBe(LOGICAL_ROWS);

    const converted = await convertImageBuffer(jpeg, {
      width: LOGICAL_COLS,
      background: "keep",
      maxColors: 16,
      trim: false,
    });
    expect(converted.cells).toHaveLength(LOGICAL_ROWS);
    expect(converted.cells.every((row) => row.length === LOGICAL_COLS)).toBe(true);
    const actual = converted.cells.map((row) => row.map((cell) => cell ?? "..").join(""));
    expect(actual).toEqual(PATTERN_CODES);
    expect(converted.notes.some((note) => note.includes("Grille pixel art détectée"))).toBe(true);
  });

  it("détoure proprement le fond blanc de la grille en mode auto", async () => {
    const jpeg = await buildPixelArtJpeg();
    const converted = await convertImageBuffer(jpeg, {
      width: LOGICAL_COLS,
      background: "auto",
      maxColors: 16,
      trim: true,
    });
    // Le cadre de 2 cases blanches est retiré, ne laissant que la figure 8 × 8.
    expect(converted.cells).toHaveLength(8);
    expect(converted.cells.every((row) => row.length === 8)).toBe(true);
    expect(converted.notes.some((note) => note.includes("Fond retiré automatiquement"))).toBe(true);
    expect(converted.cells.flat().every((code) => code !== null && code !== "01")).toBe(true);
    expect(converted.cells[2][1]).toBe("23");
    expect(converted.cells[0][1]).toBe("24");
    expect(converted.cells[3][1]).toBe("03");
    expect(converted.cells[4][2]).toBe("11");
    expect(converted.cells[4][4]).toBe("05");
    expect(converted.cells[6][1]).toBe("27");
  });
});
