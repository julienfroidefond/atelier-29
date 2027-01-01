import { describe, expect, it } from "vitest";
import { PatternValidationError } from "../errors";
import {
  analyzeCells,
  cellsToLines,
  cellsToSymbolRows,
  cloneCells,
  compileGrid,
  createEmptyCells,
  getGridDimensions,
  isEmptyCells,
  normalizeCells,
  resizeCells,
} from "../grid";
import { getBeadColor, nearestBeadColor } from "../palette";
import { GRID_SIZE } from "../types";

function emptyRows(): string[][] {
  return Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => "."));
}

function rowsWithCenterBlock(symbol = "R", size = 5): string[] {
  const rows = emptyRows();
  const start = Math.floor((GRID_SIZE - size) / 2);
  for (let y = start; y < start + size; y++) {
    for (let x = start; x < start + size; x++) rows[y][x] = symbol;
  }
  return rows.map((row) => row.join(""));
}

describe("compileGrid", () => {
  it("compile une grille en symboles et sa légende", () => {
    const { cells } = compileGrid(rowsWithCenterBlock("R", 3), { R: "10" });
    expect(cells).toHaveLength(29);
    expect(cells[14][14]).toBe("10");
    expect(cells[0][0]).toBeNull();
  });

  it("retrouve exactement une teinte de la palette sans note", () => {
    const { cells, notes } = compileGrid(rowsWithCenterBlock("R", 1), { R: "#D63A2E" });
    expect(cells[14][14]).toBe("10");
    expect(notes).toEqual([]);
  });

  it("rapproche un hexadécimal inconnu de la perle la plus proche avec une note", () => {
    const { cells, notes } = compileGrid(rowsWithCenterBlock("x", 1), { x: "#123456" });
    const code = cells[14][14];
    expect(code).not.toBeNull();
    expect(getBeadColor(code!)).toBeDefined();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("#123456");
  });

  it("signale un symbole absent de la légende", () => {
    expect(() => compileGrid(rowsWithCenterBlock("R", 1), { B: "01" })).toThrow(PatternValidationError);
    try {
      compileGrid(rowsWithCenterBlock("R", 1), { B: "01" });
    } catch (error) {
      expect((error as PatternValidationError).issues.join(" ")).toContain("Symbole « R » absent de la légende");
    }
  });

  it("compile une grille plus grande que 29 × 29, de dimensions libres", () => {
    const rows = Array.from({ length: 32 }, (_, y) =>
      Array.from({ length: 40 }, (_, x) => (y === 10 && x === 35 ? "R" : ".")).join(""),
    );
    const { cells } = compileGrid(rows, { R: "10" });
    expect(cells).toHaveLength(32);
    expect(cells[0]).toHaveLength(40);
    expect(cells[10][35]).toBe("10");
    expect(cells[31][39]).toBeNull();
    expect(getGridDimensions(cells)).toEqual({ width: 40, height: 32 });
  });

  it("accepte une grille minimale 1 × 3", () => {
    const { cells } = compileGrid(["R.."], { R: "10" });
    expect(cells).toEqual([["10", null, null]]);
  });

  it("refuse une grille non rectangulaire, une légende manquante ou une couleur invalide", () => {
    expect(() => compileGrid(["..", "..."], { R: "10" })).toThrow(PatternValidationError);
    expect(() => compileGrid([], { R: "10" })).toThrow(PatternValidationError);
    expect(() => compileGrid(["R".repeat(257)], { R: "10" })).toThrow(PatternValidationError);
    expect(() => compileGrid(rowsWithCenterBlock(), undefined)).toThrow(PatternValidationError);
    try {
      compileGrid(rowsWithCenterBlock("R", 1), { R: "99" });
    } catch (error) {
      expect((error as PatternValidationError).issues.join(" ")).toContain("n'est pas une couleur valide");
    }
  });
});

describe("cellsToSymbolRows", () => {
  it("ré-exporte les cellules puis les recompile à l'identique", () => {
    const original = createEmptyCells();
    original[3][4] = "10";
    original[3][5] = "24";
    original[20][18] = "10";

    const { rows, legend } = cellsToSymbolRows(original);
    expect(rows).toHaveLength(29);
    expect(Object.keys(legend)).toEqual(["A", "B"]);
    expect(legend.A).toBe("10");
    expect(legend.B).toBe("24");
    expect(rows[3][4]).toBe("A");
    expect(rows[3][5]).toBe("B");

    const { cells } = compileGrid(rows, legend);
    expect(cells).toEqual(original);
  });

  it("convertit en lignes textuelles avec le point pour le vide", () => {
    const cells = createEmptyCells();
    cells[0][0] = "07";
    const lines = cellsToLines(cells);
    expect(lines).toHaveLength(29);
    expect(lines[0].startsWith("07.")).toBe(true);
  });
});

describe("normalizeCells", () => {
  it("accepte les codes numériques sans zéro initial, les points et null", () => {
    const cells = createEmptyCells();
    cells[0][0] = "07";
    const input = cloneCells(cells) as unknown[][];
    input[0][1] = "9";
    input[0][2] = ".";
    input[0][3] = null;

    const result = normalizeCells(input);
    expect(result.issues).toEqual([]);
    expect(result.cells[0][0]).toBe("07");
    expect(result.cells[0][1]).toBe("09");
    expect(result.cells[0][2]).toBeNull();
    expect(result.cells[0][3]).toBeNull();
  });

  it("signale les codes inconnus et les lignes incomplètes", () => {
    const input = createEmptyCells() as unknown[][];
    input[0][0] = "99";
    input[1][1] = 12;
    input[1].push(null);

    const result = normalizeCells(input);
    expect(result.issues.length).toBeGreaterThanOrEqual(2);
    expect(result.issues.join(" ")).toContain("code de perle inconnu");
    expect(result.issues.join(" ")).toContain("cellules attendues");
  });

  it("accepte une matrice rectangulaire de dimensions libres", () => {
    const input = Array.from({ length: 35 }, () => Array.from({ length: 48 }, () => null as string | null));
    input[34][47] = "24";
    const result = normalizeCells(input);
    expect(result.issues).toEqual([]);
    expect(getGridDimensions(result.cells)).toEqual({ width: 48, height: 35 });
    expect(result.cells[34][47]).toBe("24");
  });
});

describe("resizeCells", () => {
  it("agrandit en conservant le contenu et en complétant de cases vides", () => {
    const cells = createEmptyCells(3, 2);
    cells[0][0] = "10";
    cells[1][2] = "24";
    const resized = resizeCells(cells, 5, 4);
    expect(getGridDimensions(resized)).toEqual({ width: 5, height: 4 });
    expect(resized[0][0]).toBe("10");
    expect(resized[1][2]).toBe("24");
    expect(resized[3][4]).toBeNull();
  });

  it("recadre sans dépasser les limites", () => {
    const cells = createEmptyCells(10, 10);
    cells[1][1] = "05";
    cells[9][9] = "06";
    const resized = resizeCells(cells, 4, 4);
    expect(getGridDimensions(resized)).toEqual({ width: 4, height: 4 });
    expect(resized[1][1]).toBe("05");
    const clamped = resizeCells(cells, 9999, 9999);
    expect(getGridDimensions(clamped)).toEqual({ width: 256, height: 256 });
  });
});

describe("analyzeCells", () => {
  it("compte les perles et les teintes dans l'ordre de la palette", () => {
    const cells = createEmptyCells();
    cells[0][0] = "24";
    cells[0][1] = "10";
    cells[1][0] = "24";
    cells[2][2] = "01";

    const analysis = analyzeCells(cells);
    expect(analysis.beads).toBe(4);
    expect(analysis.colors).toBe(3);
    expect(analysis.usage.map((item) => item.code)).toEqual(["01", "10", "24"]);
    expect(analysis.usage.find((item) => item.code === "24")?.count).toBe(2);
  });

  it("détecte une grille vide", () => {
    expect(isEmptyCells(createEmptyCells())).toBe(true);
    const cells = createEmptyCells();
    cells[10][10] = "10";
    expect(isEmptyCells(cells)).toBe(false);
  });
});

describe("palette", () => {
  it("rapproche une couleur exacte ou voisine d'une perle", () => {
    const exact = nearestBeadColor("#D63A2E");
    expect(exact?.exact).toBe(true);
    expect(exact?.color.code).toBe("10");

    const near = nearestBeadColor("#D93B2F");
    expect(near?.exact).toBe(false);
    expect(near?.color.code).toBe("10");

    expect(nearestBeadColor("pas une couleur")).toBeNull();
  });
});
