import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Editor } from "@/components/Editor";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Composer un modèle",
  description:
    "Dessinez un modèle de perles à repasser sur la grille de l'atelier, de dimensions libres : crayon, gomme, pot de peinture et pipette, puis publication dans la galerie.",
  path: "/atelier",
  keywords: ["éditeur de perles à repasser", "créer un modèle pixel art", "grille perles à repasser"],
});

export default function AtelierPage() {
  return (
    <div className="wrap py-8 md:py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-accent"
      >
        <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Toute la galerie
      </Link>

      <header className="mt-6 flex flex-col gap-4 border-b border-line pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow flex items-center gap-2">
            <span className="inline-block h-px w-6 bg-accent" />
            L&apos;atelier · nouveau modèle
          </p>
          <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.2rem)] font-semibold leading-[1.03] tracking-[-0.025em]">
            Composer un modèle
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-soft">
            Une grille de dimensions libres (29 × 29 par défaut, jusqu&apos;à 256 × 256), 40 teintes et quelques outils. Dessinez, nommez, publiez : la grille de pose est générée automatiquement.
          </p>
        </div>
        <p className="shrink-0 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-faint">
          Grille libre · palette 40
        </p>
      </header>

      <div className="mt-8">
        <Editor />
      </div>
    </div>
  );
}
