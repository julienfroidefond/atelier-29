import { beforeAll, describe, expect, it } from "vitest";
import { AppError, PatternNotFoundError } from "../errors";
import { GRID_SIZE } from "../types";
import { createPatternFromPayload, deletePatternBySlug, updatePatternFromPayload } from "../pattern-service";
import { getPatternBySlug, listPatternCards, listPatterns } from "../repository";

function rowsWithBlock(symbol = "R", size = 3): string[] {
  const rows = Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => "."));
  for (let y = 10; y < 10 + size; y++) {
    for (let x = 10; x < 10 + size; x++) rows[y][x] = symbol;
  }
  return rows.map((row) => row.join(""));
}

beforeAll(async () => {
  // Premier accès : crée le schéma et seede les cinq modèles de départ.
  const seedPatterns = await listPatterns();
  expect(seedPatterns.length).toBeGreaterThanOrEqual(5);
});

describe("seed et lecture", () => {
  it("contient les cinq modèles de départ", async () => {
    const patterns = await listPatterns();
    const slugs = patterns.map((pattern) => pattern.slug);
    expect(slugs).toContain("champignon-a-pois-rouges");
    expect(slugs).toContain("renard-curieux");
    expect(slugs).toContain("papillon-bleu");
  });

  it("relit une grille complète 29 × 29", async () => {
    const pattern = await getPatternBySlug("renard-curieux");
    expect(pattern).not.toBeNull();
    expect(pattern!.cells).toHaveLength(29);
    expect(pattern!.cells.every((row) => row.length === 29)).toBe(true);
  });

  it("filtre par tag et par recherche", async () => {
    const nature = await listPatterns({ tag: "nature" });
    expect(nature.length).toBeGreaterThanOrEqual(3);
    expect(nature.every((pattern) => pattern.tags.includes("nature"))).toBe(true);

    const search = await listPatterns({ q: "renard" });
    expect(search.map((pattern) => pattern.slug)).toContain("renard-curieux");
  });

  it("fournit les cellules pour les vignettes de la galerie", async () => {
    const cards = await listPatternCards();
    expect(cards.length).toBeGreaterThanOrEqual(5);
    const renard = cards.find((card) => card.slug === "renard-curieux");
    expect(renard?.cells).toHaveLength(29);
  });
});

describe("création, modification, suppression", () => {
  it("crée un modèle, dérive le slug et gère les collisions avec -2", async () => {
    const name = `Modèle d'essai ${Date.now()}`;
    const first = await createPatternFromPayload({
      name,
      tags: ["#Essai"],
      rows: rowsWithBlock("R"),
      legend: { R: "10" },
    });
    expect(first.pattern.slug).toMatch(/^modele-d-essai-\d+$/);
    expect(first.pattern.tags).toEqual(["essai"]);

    const second = await createPatternFromPayload({
      name,
      rows: rowsWithBlock("B"),
      legend: { B: "24" },
    });
    expect(second.pattern.slug).toBe(`${first.pattern.slug}-2`);

    await deletePatternBySlug(first.pattern.slug);
    await deletePatternBySlug(second.pattern.slug);
  });

  it("refuse un slug explicite déjà pris avec une erreur 409", async () => {
    try {
      await createPatternFromPayload({
        name: "Doublon",
        slug: "renard-curieux",
        rows: rowsWithBlock(),
        legend: { R: "10" },
      });
      throw new Error("aurait dû échouer");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).status).toBe(409);
    }
  });

  it("modifie un modèle sans changer son slug", async () => {
    const created = await createPatternFromPayload({
      name: "À modifier",
      rows: rowsWithBlock(),
      legend: { R: "10" },
    });
    const slug = created.pattern.slug;

    const updated = await updatePatternFromPayload(slug, {
      name: "Modifié",
      description: "Nouvelle description",
      tags: ["Été", "essai"],
    });
    expect(updated.pattern.name).toBe("Modifié");
    expect(updated.pattern.tags).toEqual(["été", "essai"]);
    expect(updated.pattern.slug).toBe(slug);

    const reloaded = await getPatternBySlug(slug);
    expect(reloaded?.name).toBe("Modifié");

    await deletePatternBySlug(slug);
  });

  it("conserve les dimensions d'une grille plus grande que 29 × 29", async () => {
    const rows = Array.from({ length: 32 }, () => ".".repeat(40));
    rows[5] = ".".repeat(12) + "R".repeat(6) + ".".repeat(22);
    const created = await createPatternFromPayload({
      name: `Grand format ${Date.now()}`,
      rows,
      legend: { R: "10" },
    });
    expect(created.pattern.width).toBe(40);
    expect(created.pattern.height).toBe(32);

    const reloaded = await getPatternBySlug(created.pattern.slug);
    expect(reloaded?.width).toBe(40);
    expect(reloaded?.height).toBe(32);
    expect(reloaded?.cells).toHaveLength(32);

    const cards = await listPatternCards();
    const card = cards.find((item) => item.slug === created.pattern.slug);
    expect(card?.width).toBe(40);
    expect(card?.height).toBe(32);

    const resizedRows = Array.from({ length: 30 }, () => ".".repeat(30));
    resizedRows[0] = "R" + ".".repeat(29);
    const resized = await updatePatternFromPayload(created.pattern.slug, {
      rows: resizedRows,
      legend: { R: "10" },
    });
    expect(resized.pattern.width).toBe(30);
    expect(resized.pattern.height).toBe(30);

    await deletePatternBySlug(created.pattern.slug);
  });

  it("renvoie 404 pour un slug inconnu", async () => {
    await expect(updatePatternFromPayload("inexistant", { name: "X" })).rejects.toBeInstanceOf(
      PatternNotFoundError,
    );
    await expect(deletePatternBySlug("inexistant")).rejects.toBeInstanceOf(PatternNotFoundError);
  });

  it("supprime un modèle", async () => {
    const created = await createPatternFromPayload({
      name: "Éphémère",
      rows: rowsWithBlock(),
      legend: { R: "10" },
    });
    await deletePatternBySlug(created.pattern.slug);
    expect(await getPatternBySlug(created.pattern.slug)).toBeNull();
  });
});
