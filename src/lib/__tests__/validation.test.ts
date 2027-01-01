import { describe, expect, it } from "vitest";
import { PatternValidationError } from "../errors";
import { GRID_SIZE } from "../types";
import { parseCreateInput, parseUpdateInput } from "../validation";

function rowsWithBlock(symbol = "R", size = 3): string[] {
  const rows = Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => "."));
  const start = 5;
  for (let y = start; y < start + size; y++) {
    for (let x = start; x < start + size; x++) rows[y][x] = symbol;
  }
  return rows.map((row) => row.join(""));
}

describe("parseCreateInput", () => {
  it("normalise les tags, complète les valeurs par défaut et dérive le slug", () => {
    const input = parseCreateInput({
      name: "Cœur d'été",
      description: "  Un cœur  ",
      tags: ["#Nature", " nature ", "Été", ""],
      rows: rowsWithBlock("R"),
      legend: { R: "10" },
    });

    expect(input.name).toBe("Cœur d'été");
    expect(input.description).toBe("Un cœur");
    expect(input.tags).toEqual(["nature", "été"]);
    expect(input.slug).toBeUndefined();
    expect(input.notes).toEqual([]);
    expect(input.cells[5][5]).toBe("10");
  });

  it("nettoie un slug explicite", () => {
    const input = parseCreateInput({
      name: "Test",
      slug: "Mon Super Slugs !",
      rows: rowsWithBlock(),
      legend: { R: "10" },
    });
    expect(input.slug).toBe("mon-super-slugs");
  });

  it("remonte les notes de conversion d'un hexadécimal", () => {
    const input = parseCreateInput({
      name: "Test",
      rows: rowsWithBlock("R"),
      legend: { R: "#123456" },
    });
    expect(input.notes).toHaveLength(1);
  });

  it("refuse une grille vide", () => {
    try {
      parseCreateInput({ name: "Vide", rows: rowsWithBlock("R", 0), legend: { R: "10" } });
      throw new Error("aurait dû échouer");
    } catch (error) {
      expect(error).toBeInstanceOf(PatternValidationError);
      expect((error as PatternValidationError).issues.join(" ")).toContain("grille est vide");
    }
  });

  it("refuse rows sans legend, legend sans rows, et le mélange rows + cells", () => {
    expect(() => parseCreateInput({ name: "A", rows: rowsWithBlock() })).toThrow(PatternValidationError);
    expect(() => parseCreateInput({ name: "B", legend: { R: "10" } })).toThrow(PatternValidationError);
    expect(() =>
      parseCreateInput({
        name: "C",
        rows: rowsWithBlock(),
        legend: { R: "10" },
        cells: Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => null)),
      }),
    ).toThrow(PatternValidationError);
  });

  it("accepte une grille plus grande que 29 × 29 et refuse les grilles non rectangulaires", () => {
    const rows = Array.from({ length: 36 }, () => ".".repeat(49));
    rows[3] = ".".repeat(20) + "R".repeat(5) + ".".repeat(24);
    const parsed = parseCreateInput({ name: "Grand modèle", rows, legend: { R: "10" } });
    expect(parsed.cells).toHaveLength(36);
    expect(parsed.cells[0]).toHaveLength(49);
    expect(parsed.cells[3][20]).toBe("10");

    const ragged = rows.map((row, index) => (index === 1 ? row.slice(0, 10) : row));
    expect(() => parseCreateInput({ name: "Irrégulier", rows: ragged, legend: { R: "10" } })).toThrow(
      PatternValidationError,
    );
  });

  it("accepte l'alternative cells et refuse les codes inconnus", () => {
    const cells = Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => null as string | null));
    cells[2][2] = "24";
    const parsed = parseCreateInput({ name: "Cells", cells });
    expect(parsed.cells[2][2]).toBe("24");

    const bad = cells.map((row) => [...row]);
    bad[0][0] = "99";
    try {
      parseCreateInput({ name: "Bad cells", cells: bad });
      throw new Error("aurait dû échouer");
    } catch (error) {
      expect((error as PatternValidationError).issues.join(" ")).toContain("code de perle inconnu");
    }
  });

  it("applique les limites de nom, description et tags", () => {
    expect(() => parseCreateInput({ name: "x".repeat(81), rows: rowsWithBlock(), legend: { R: "10" } })).toThrow(
      PatternValidationError,
    );
    expect(() =>
      parseCreateInput({ name: "ok", description: "x".repeat(601), rows: rowsWithBlock(), legend: { R: "10" } }),
    ).toThrow(PatternValidationError);
    expect(() =>
      parseCreateInput({
        name: "ok",
        tags: ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"],
        rows: rowsWithBlock(),
        legend: { R: "10" },
      }),
    ).toThrow(PatternValidationError);
  });
});

describe("parseUpdateInput", () => {
  it("exige au moins une modification", () => {
    expect(() => parseUpdateInput({})).toThrow(PatternValidationError);
    expect(() => parseUpdateInput({ legend: { R: "10" } })).toThrow(PatternValidationError);
  });

  it("accepte une modification partielle", () => {
    const parsed = parseUpdateInput({ name: "Nouveau nom", tags: ["#Été"] });
    expect(parsed.name).toBe("Nouveau nom");
    expect(parsed.tags).toEqual(["été"]);
    expect(parsed.description).toBeUndefined();
    expect(parsed.cells).toBeUndefined();
  });

  it("accepte une nouvelle grille en cells", () => {
    const cells = Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => null as string | null));
    cells[1][1] = "05";
    const parsed = parseUpdateInput({ cells });
    expect(parsed.cells?.[1][1]).toBe("05");
  });

  it("refuse une nouvelle grille vide", () => {
    const cells = Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => null as string | null));
    expect(() => parseUpdateInput({ cells })).toThrow(PatternValidationError);
  });
});
