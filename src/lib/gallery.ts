import type { PatternSummary } from "./types";

export type SizeFilter = "all" | "small" | "medium" | "large" | "xlarge";

export type GallerySort = "recent" | "name" | "size-asc" | "size-desc" | "beads-asc" | "beads-desc";

export interface SizeBucket {
  id: Exclude<SizeFilter, "all">;
  label: string;
  min: number;
  max: number;
}

/** Plages de taille calculées sur le côté le plus long de la grille. */
export const SIZE_BUCKETS: readonly SizeBucket[] = [
  { id: "small", label: "≤ 29 cases", min: 1, max: 29 },
  { id: "medium", label: "30–49 cases", min: 30, max: 49 },
  { id: "large", label: "50–69 cases", min: 50, max: 69 },
  { id: "xlarge", label: "70+ cases", min: 70, max: Number.POSITIVE_INFINITY },
] as const;

export const SORT_OPTIONS: readonly { value: GallerySort; label: string }[] = [
  { value: "recent", label: "Plus récents" },
  { value: "name", label: "Nom (A → Z)" },
  { value: "size-asc", label: "Taille croissante" },
  { value: "size-desc", label: "Taille décroissante" },
  { value: "beads-asc", label: "Perles croissantes" },
  { value: "beads-desc", label: "Perles décroissantes" },
] as const;

export interface GalleryOptions {
  query?: string;
  tag?: string | null;
  size?: SizeFilter;
  sort?: GallerySort;
}

type GalleryPattern = Pick<
  PatternSummary,
  "name" | "description" | "tags" | "width" | "height" | "beads" | "updatedAt"
>;

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function getSizeBucket(width: number, height: number): Exclude<SizeFilter, "all"> {
  const longestSide = Math.max(width, height);
  if (longestSide <= 29) return "small";
  if (longestSide <= 49) return "medium";
  if (longestSide <= 69) return "large";
  return "xlarge";
}

export function matchesSizeFilter(width: number, height: number, filter: SizeFilter): boolean {
  if (filter === "all") return true;
  return getSizeBucket(width, height) === filter;
}

function compareNames(a: GalleryPattern, b: GalleryPattern): number {
  return a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
}

function compareSize(a: GalleryPattern, b: GalleryPattern): number {
  const areaDiff = a.width * a.height - b.width * b.height;
  if (areaDiff !== 0) return areaDiff;
  const longestSideDiff = Math.max(a.width, a.height) - Math.max(b.width, b.height);
  if (longestSideDiff !== 0) return longestSideDiff;
  return compareNames(a, b);
}

export function filterAndSortPatterns<T extends GalleryPattern>(
  patterns: T[],
  options: GalleryOptions = {},
): T[] {
  const query = normalizeSearch(options.query?.trim() ?? "");
  const tag = options.tag ?? null;
  const size = options.size ?? "all";
  const sort = options.sort ?? "recent";

  const filtered = patterns.filter((pattern) => {
    if (tag && !pattern.tags.includes(tag)) return false;
    if (!matchesSizeFilter(pattern.width, pattern.height, size)) return false;
    if (!query) return true;
    const haystack = normalizeSearch(
      `${pattern.name} ${pattern.description} ${pattern.tags.join(" ")}`,
    );
    return haystack.includes(query);
  });

  if (sort === "recent") {
    return [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  return [...filtered].sort((a, b) => {
    switch (sort) {
      case "name":
        return compareNames(a, b);
      case "size-asc":
        return compareSize(a, b);
      case "size-desc":
        return compareSize(b, a);
      case "beads-asc":
        return a.beads - b.beads || compareSize(a, b);
      case "beads-desc":
        return b.beads - a.beads || compareSize(a, b);
    }
  });
}
