"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { PatternCard } from "@/components/PatternCard";
import {
  filterAndSortPatterns,
  getSizeBucket,
  SIZE_BUCKETS,
  SORT_OPTIONS,
  type GallerySort,
  type SizeFilter,
} from "@/lib/gallery";
import type { PatternCardData } from "@/lib/repository";

const TAG_FILTER_LIMIT = 12;

interface PatternGalleryProps {
  patterns: PatternCardData[];
}

export function PatternGallery({ patterns }: PatternGalleryProps) {
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeSize, setActiveSize] = useState<SizeFilter>("all");
  const [sort, setSort] = useState<GallerySort>("recent");
  const [showAllTags, setShowAllTags] = useState(false);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pattern of patterns) {
      for (const tag of pattern.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"));
  }, [patterns]);

  const visibleTagCounts = useMemo(() => {
    if (showAllTags) return tagCounts;
    const topTags = tagCounts.slice(0, TAG_FILTER_LIMIT);
    if (activeTag && !topTags.some(([tag]) => tag === activeTag)) {
      const active = tagCounts.find(([tag]) => tag === activeTag);
      if (active) return [...topTags, active];
    }
    return topTags;
  }, [tagCounts, showAllTags, activeTag]);

  const hiddenTagCount = showAllTags ? 0 : tagCounts.length - visibleTagCounts.length;

  const sizeCounts = useMemo(() => {
    const counts: Record<SizeFilter, number> = {
      all: patterns.length,
      small: 0,
      medium: 0,
      large: 0,
      xlarge: 0,
    };
    for (const pattern of patterns) {
      counts[getSizeBucket(pattern.width, pattern.height)] += 1;
    }
    return counts;
  }, [patterns]);

  const filtered = useMemo(
    () =>
      filterAndSortPatterns(patterns, {
        query,
        tag: activeTag,
        size: activeSize,
        sort,
      }),
    [patterns, query, activeTag, activeSize, sort],
  );

  const isFiltered = query.trim().length > 0 || activeTag !== null || activeSize !== "all";

  const clearFilters = () => {
    setQuery("");
    setActiveTag(null);
    setActiveSize("all");
  };

  return (
    <div>
      <div className="border-y border-line py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <label htmlFor="gallery-search" className="sr-only">
              Rechercher un modèle
            </label>
            <input
              id="gallery-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Champignon, renard, nature…"
              className="field pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="gallery-size" className="sr-only">
              Filtrer par taille
            </label>
            <select
              id="gallery-size"
              value={activeSize}
              onChange={(event) => setActiveSize(event.target.value as SizeFilter)}
              title="Filtrer par taille (côté le plus long de la grille)"
              className="field w-auto cursor-pointer text-sm"
            >
              <option value="all">Toutes tailles ({sizeCounts.all})</option>
              {SIZE_BUCKETS.map((bucket) => (
                <option key={bucket.id} value={bucket.id}>
                  {bucket.label} ({sizeCounts[bucket.id]})
                </option>
              ))}
            </select>

            <label htmlFor="gallery-sort" className="sr-only">
              Trier les modèles
            </label>
            <select
              id="gallery-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as GallerySort)}
              className="field w-auto cursor-pointer text-sm"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par tag">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            aria-pressed={activeTag === null}
            className={`rounded-full border px-3 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.06em] transition-colors ${
              activeTag === null
                ? "border-ink bg-ink text-card"
                : "border-line bg-paper text-ink-soft hover:border-line-strong hover:text-ink"
            }`}
          >
            Tous <span className="opacity-60">{patterns.length}</span>
          </button>
          {visibleTagCounts.map(([tag, count]) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTag((current) => (current === tag ? null : tag))}
              aria-pressed={activeTag === tag}
              className={`rounded-full border px-3 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.06em] transition-colors ${
                activeTag === tag
                  ? "border-accent bg-accent text-card"
                  : "border-line bg-paper text-ink-soft hover:border-line-strong hover:text-ink"
              }`}
            >
              #{tag} <span className="opacity-60">{count}</span>
            </button>
          ))}
          {tagCounts.length > TAG_FILTER_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAllTags((current) => !current)}
              aria-expanded={showAllTags}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong bg-transparent px-3 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.06em] text-ink-soft transition-colors hover:border-accent hover:text-accent-deep"
            >
              {showAllTags ? (
                <ChevronUp aria-hidden className="h-3 w-3" />
              ) : (
                <ChevronDown aria-hidden className="h-3 w-3" />
              )}
              {showAllTags ? "Voir moins" : `Voir plus (${hiddenTagCount})`}
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between gap-4">
        <p className="font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink-soft" role="status">
          {filtered.length} {filtered.length > 1 ? "modèles" : "modèle"}
          {isFiltered ? ` sur ${patterns.length}` : ""}
        </p>
        {isFiltered ? (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-soft underline decoration-line underline-offset-4 transition-colors hover:text-accent"
          >
            <X aria-hidden className="h-3 w-3" /> Effacer les filtres
          </button>
        ) : null}
      </div>

      {filtered.length > 0 ? (
        <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((pattern) => (
            <li key={pattern.slug} className="min-w-0">
              <PatternCard pattern={pattern} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="panel mt-5 flex flex-col items-center px-6 py-16 text-center">
          <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-paper-deep font-display text-2xl text-ink-soft">
            ?
          </span>
          <h3 className="mt-5 font-display text-2xl font-semibold">Aucun modèle ne correspond</h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
            {patterns.length === 0
              ? "La galerie est encore vide. Composez le premier modèle ou demandez-le à votre agent via le serveur MCP."
              : "Essayez un autre mot-clé, retirez le tag ou la taille sélectionnés, ou composez vous-même ce modèle manquant."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {isFiltered ? (
              <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>
                Voir tous les modèles
              </button>
            ) : null}
            <Link href="/atelier" className="btn btn-ink btn-sm">
              Composer un modèle
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
