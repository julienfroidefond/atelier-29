import { describe, expect, it } from "vitest";
import { ImageProcessingError } from "../errors";
import {
  choosePreviewScale,
  convertRgbaToCells,
  DEFAULT_BACKGROUND_TOLERANCE,
  DEFAULT_MAX_COLORS,
  PREVIEW_EMPTY_HEX,
  renderCellsRgba,
  trimEmptyEdges,
  type RgbaImage,
} from "../image-conversion";

type Rgba = [number, number, number, number];

function imageFromRows(rows: Rgba[][]): RgbaImage {
  const height = rows.length;
  const width = rows[0].length;
  const data = new Uint8Array(width * height * 4);
  rows.forEach((row, y) => {
    row.forEach((pixel, x) => {
      const offset = (y * width + x) * 4;
      data[offset] = pixel[0];
      data[offset + 1] = pixel[1];
      data[offset + 2] = pixel[2];
      data[offset + 3] = pixel[3];
    });
  });
  return { width, height, data };
}

function solid(width: number, height: number, pixel: Rgba): RgbaImage {
  return imageFromRows(Array.from({ length: height }, () => Array.from({ length: width }, () => pixel)));
}

const VERMILLON: Rgba = [214, 58, 46, 255];
const BLEU_ROI: Rgba = [64, 120, 202, 255];
const VERT_PRAIRIE: Rgba = [80, 175, 92, 255];
const BLANC: Rgba = [255, 255, 255, 255];
const TRANSPARENT: Rgba = [0, 0, 0, 0];

describe("convertRgbaToCells — couleurs et transparence", () => {
  it("mappe les couleurs exactes de la palette et laisse les pixels transparents vides", () => {
    const image = imageFromRows([[VERMILLON, BLEU_ROI, TRANSPARENT]]);
    const { cells, notes } = convertRgbaToCells(image, { trim: false });
    expect(cells).toEqual([["10", "34", null]]);
    expect(notes).toEqual([]);
  });

  it("recadre les marges vides par défaut et les conserve avec trim: false", () => {
    const image = imageFromRows([
      [TRANSPARENT, TRANSPARENT, TRANSPARENT],
      [TRANSPARENT, VERMILLON, TRANSPARENT],
      [TRANSPARENT, TRANSPARENT, TRANSPARENT],
    ]);

    const trimmed = convertRgbaToCells(image);
    expect(trimmed.cells).toEqual([["10"]]);
    expect(trimmed.notes.some((note) => note.includes("Marges vides recadrées"))).toBe(true);

    const kept = convertRgbaToCells(image, { trim: false });
    expect(kept.cells).toHaveLength(3);
    expect(kept.cells[0]).toEqual([null, null, null]);
    expect(kept.cells[1]).toEqual([null, "10", null]);
  });

  it("refuse une image entièrement vide ou entièrement retirée", () => {
    const transparent = solid(3, 3, TRANSPARENT);
    expect(() => convertRgbaToCells(transparent)).toThrow(ImageProcessingError);

    const white = solid(4, 4, BLANC);
    expect(() => convertRgbaToCells(white, { background: "auto" })).toThrow(ImageProcessingError);
  });

  it("valide les dimensions et la taille du tampon", () => {
    expect(() => convertRgbaToCells({ width: 0, height: 1, data: new Uint8Array() })).toThrow(
      ImageProcessingError,
    );
    expect(() => convertRgbaToCells({ width: 2, height: 2, data: new Uint8Array(4) })).toThrow(
      ImageProcessingError,
    );
    expect(() => convertRgbaToCells({ width: 257, height: 1, data: new Uint8Array(257 * 4) })).toThrow(
      ImageProcessingError,
    );
  });
});

describe("convertRgbaToCells — détourage du fond", () => {
  it("retire le fond automatique depuis les bords sans toucher aux zones intérieures", () => {
    const rows: Rgba[][] = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => BLANC));
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) rows[y][x] = VERMILLON;
    }
    rows[2][2] = BLANC; // trou blanc entouré de rouge : ne doit pas être retiré

    const { cells, notes } = convertRgbaToCells(imageFromRows(rows), {
      background: "auto",
      trim: false,
    });
    expect(cells[0][0]).toBeNull();
    expect(cells[0][4]).toBeNull();
    expect(cells[4][4]).toBeNull();
    expect(cells[1][1]).toBe("10");
    expect(cells[2][2]).toBe("01");
    expect(notes.some((note) => note.includes("Fond retiré automatiquement"))).toBe(true);

    const kept = convertRgbaToCells(imageFromRows(rows), { trim: false });
    expect(kept.cells[0][0]).toBe("01");
    expect(kept.cells[2][2]).toBe("01");
  });

  it("accepte un fond hexadécimal, la casse de « auto » et rejette une couleur invalide", () => {
    const image = imageFromRows([
      [BLANC, BLANC, BLANC],
      [BLANC, VERMILLON, BLANC],
      [BLANC, BLANC, BLANC],
    ]);

    const hex = convertRgbaToCells(image, { background: "#ffffff", trim: false });
    expect(hex.cells[0][0]).toBeNull();
    expect(hex.cells[1][1]).toBe("10");
    expect(hex.notes.some((note) => note.includes("#FFFFFF"))).toBe(true);

    const autoUpper = convertRgbaToCells(image, { background: "AUTO", trim: false });
    expect(autoUpper.cells[0][0]).toBeNull();

    expect(() => convertRgbaToCells(image, { background: "pas-une-couleur" })).toThrow(
      ImageProcessingError,
    );
  });

  it("conserve le fond quand les bords sont trop bigarrés pour une détection automatique", () => {
    const image = imageFromRows([[VERMILLON, BLEU_ROI, VERT_PRAIRIE, BLANC]]);
    const { cells, notes } = convertRgbaToCells(image, {
      background: "auto",
      backgroundTolerance: 0,
      trim: false,
    });
    expect(cells[0].every((cell) => cell !== null)).toBe(true);
    expect(notes.some((note) => note.includes("Fond automatique non détecté"))).toBe(true);
    expect(DEFAULT_BACKGROUND_TOLERANCE).toBe(12);
  });
});

describe("convertRgbaToCells — palette, dithering et recadrage", () => {
  it("limite le nombre de teintes en gardant les plus fréquentes", () => {
    const image = imageFromRows([[VERMILLON, VERMILLON, BLEU_ROI, VERT_PRAIRIE]]);

    const one = convertRgbaToCells(image, { maxColors: 1, trim: false });
    expect(new Set(one.cells[0])).toEqual(new Set(["10"]));
    expect(one.notes.some((note) => note.includes("Palette réduite à 1 teintes"))).toBe(true);

    const two = convertRgbaToCells(image, { maxColors: 2, trim: false });
    const used = new Set(two.cells[0]);
    expect(used.size).toBe(2);
    expect(used.has("10")).toBe(true);
    expect(two.notes.some((note) => note.includes("3 détectées avant réduction"))).toBe(true);

    const all = convertRgbaToCells(image, { maxColors: 40, trim: false });
    expect(new Set(all.cells[0])).toEqual(new Set(["10", "34", "30"]));
    expect(all.notes).toEqual([]);
    expect(DEFAULT_MAX_COLORS).toBe(16);
  });

  it("produit un tramage différent de la quantification simple avec le dithering", () => {
    const gris: Rgba = [128, 128, 128, 255];
    const image = solid(8, 8, gris);
    const plain = convertRgbaToCells(image, { trim: false });
    const dithered = convertRgbaToCells(image, { dithering: true, trim: false });

    const plainCodes = new Set(plain.cells.flat());
    const ditheredCodes = new Set(dithered.cells.flat());
    expect(plainCodes.size).toBe(1);
    expect(ditheredCodes.size).toBeGreaterThan(1);
    expect(dithered.cells).toHaveLength(8);
    expect(dithered.cells.every((row) => row.length === 8 && row.every((code) => code !== null))).toBe(
      true,
    );
  });

  it("retire les bords vides avec trimEmptyEdges", () => {
    const cells = [
      [null, null, null],
      [null, "10", null],
      [null, "10", null],
      [null, null, null],
    ];
    expect(trimEmptyEdges(cells)).toEqual([
      ["10"],
      ["10"],
    ]);
    const empty = [
      [null, null],
      [null, null],
    ];
    expect(trimEmptyEdges(empty)).toEqual(empty);
    expect(trimEmptyEdges([])).toEqual([]);
  });
});

describe("aperçu PNG (rendu RGBA)", () => {
  it("choisit une échelle bornée pour rester lisible", () => {
    expect(choosePreviewScale(1, 1)).toBe(16);
    expect(choosePreviewScale(48, 48)).toBe(16);
    expect(choosePreviewScale(256, 256)).toBe(4);
    expect(choosePreviewScale(2048, 1)).toBe(1);
  });

  it("rend chaque perle et les cases vides sur un fond neutre", () => {
    const rendered = renderCellsRgba([["10", null]], 4);
    expect(rendered.width).toBe(8);
    expect(rendered.height).toBe(4);
    expect(Array.from(rendered.data.slice(0, 4))).toEqual([214, 58, 46, 255]);
    const emptyOffset = 4 * 4;
    const emptyRgb = [216, 210, 198]; // #D8D2C6
    expect(Array.from(rendered.data.slice(emptyOffset, emptyOffset + 4))).toEqual([...emptyRgb, 255]);
    expect(PREVIEW_EMPTY_HEX).toBe("#D8D2C6");
  });
});
