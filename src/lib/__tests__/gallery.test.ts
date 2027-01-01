import { describe, expect, it } from "vitest";
import { filterAndSortPatterns, getSizeBucket } from "../gallery";

const patterns = [
  {
    name: "Zèbre",
    description: "Un animal rayé",
    tags: ["animal", "nature"],
    width: 29,
    height: 29,
    beads: 400,
    colors: 4,
    updatedAt: "2027-01-01T10:00:00.000Z",
  },
  {
    name: "Champignon",
    description: "Petit champignon rouge",
    tags: ["nature"],
    width: 20,
    height: 22,
    beads: 200,
    colors: 3,
    updatedAt: "2027-01-03T10:00:00.000Z",
  },
  {
    name: "Renard",
    description: "Un renard curieux",
    tags: ["animal"],
    width: 41,
    height: 37,
    beads: 850,
    colors: 5,
    updatedAt: "2027-01-02T10:00:00.000Z",
  },
  {
    name: "Paysage",
    description: "Grande vague",
    tags: ["nature", "mer"],
    width: 80,
    height: 60,
    beads: 3200,
    colors: 8,
    updatedAt: "2026-12-31T10:00:00.000Z",
  },
];

describe("galerie : filtre et tri", () => {
  it("classe les dimensions dans les bonnes plages", () => {
    expect(getSizeBucket(29, 29)).toBe("small");
    expect(getSizeBucket(29, 69)).toBe("large");
    expect(getSizeBucket(41, 37)).toBe("medium");
    expect(getSizeBucket(80, 60)).toBe("xlarge");
  });

  it("filtre par taille sur le côté le plus long", () => {
    expect(filterAndSortPatterns(patterns, { size: "small" }).map((p) => p.name)).toEqual([
      "Champignon",
      "Zèbre",
    ]);
    expect(filterAndSortPatterns(patterns, { size: "medium" }).map((p) => p.name)).toEqual([
      "Renard",
    ]);
    expect(filterAndSortPatterns(patterns, { size: "large" })).toHaveLength(0);
    expect(filterAndSortPatterns(patterns, { size: "xlarge" }).map((p) => p.name)).toEqual([
      "Paysage",
    ]);
  });

  it("combine recherche, tag et taille", () => {
    const result = filterAndSortPatterns(patterns, {
      query: "animal",
      tag: "nature",
      size: "small",
    });
    expect(result.map((p) => p.name)).toEqual(["Zèbre"]);
  });

  it("trie par défaut du plus récent au plus ancien", () => {
    expect(filterAndSortPatterns(patterns).map((p) => p.name)).toEqual([
      "Champignon",
      "Renard",
      "Zèbre",
      "Paysage",
    ]);
  });

  it("trie par nom, taille et nombre de perles", () => {
    expect(filterAndSortPatterns(patterns, { sort: "name" }).map((p) => p.name)).toEqual([
      "Champignon",
      "Paysage",
      "Renard",
      "Zèbre",
    ]);
    expect(filterAndSortPatterns(patterns, { sort: "size-asc" }).map((p) => p.name)).toEqual([
      "Champignon",
      "Zèbre",
      "Renard",
      "Paysage",
    ]);
    expect(filterAndSortPatterns(patterns, { sort: "size-desc" }).map((p) => p.name)).toEqual([
      "Paysage",
      "Renard",
      "Zèbre",
      "Champignon",
    ]);
    expect(filterAndSortPatterns(patterns, { sort: "beads-desc" }).map((p) => p.name)).toEqual([
      "Paysage",
      "Renard",
      "Zèbre",
      "Champignon",
    ]);
  });
});
