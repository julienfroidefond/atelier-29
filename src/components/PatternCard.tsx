import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PixelArt } from "@/components/PixelArt";
import type { PatternCardData } from "@/lib/repository";

interface PatternCardProps {
  pattern: PatternCardData;
  featured?: boolean;
}

export function PatternCard({ pattern, featured = false }: PatternCardProps) {
  return (
    <Link
      href={`/modeles/${pattern.slug}`}
      className="panel group flex flex-col overflow-hidden transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-[0_26px_50px_-30px_rgba(31,28,25,0.55)]"
    >
      <div className="dot-paper relative flex aspect-[5/4] items-center justify-center overflow-hidden p-6">
        <span className="tag absolute left-3 top-3 border-line/80 bg-card/90 text-[0.6rem]">
          {pattern.width} × {pattern.height}
        </span>
        <PixelArt
          cells={pattern.cells}
          label={`Aperçu du modèle ${pattern.name}`}
          className={`h-full w-full ${featured ? "max-h-[250px] max-w-[250px]" : "max-h-[200px] max-w-[200px]"} transition-transform duration-300 group-hover:scale-[1.035] [filter:drop-shadow(0_12px_14px_rgba(31,28,25,0.2))]`}
        />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 font-display text-[1.3rem] font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">
            {pattern.name}
          </h3>
          <ArrowUpRight
            aria-hidden
            className="mt-1 h-4 w-4 shrink-0 text-ink-faint transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
          />
        </div>
        {pattern.description ? (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
            {pattern.description}
          </p>
        ) : null}

        {pattern.tags.length > 0 ? (
          <ul className="mt-3.5 flex flex-wrap gap-1.5" aria-label="Tags">
            {pattern.tags.slice(0, 4).map((tag) => (
              <li key={tag} className="tag">
                #{tag}
              </li>
            ))}
            {pattern.tags.length > 4 ? (
              <li
                className="tag border-dashed border-line-strong bg-transparent text-ink-faint"
                title={`${pattern.tags.length - 4} autre${pattern.tags.length - 4 > 1 ? "s" : ""} tag${pattern.tags.length - 4 > 1 ? "s" : ""} sur la fiche du modèle`}
              >
                +{pattern.tags.length - 4}
              </li>
            ) : null}
          </ul>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line/70 pt-4 font-mono text-[0.66rem] uppercase tracking-[0.08em] text-ink-faint">
          <span>{pattern.beads} perles</span>
          <span>
            {pattern.colors} {pattern.colors > 1 ? "teintes" : "teinte"}
          </span>
        </div>
      </div>
    </Link>
  );
}
