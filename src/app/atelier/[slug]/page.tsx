import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { Editor } from "@/components/Editor";
import { getPatternBySlug } from "@/lib/repository";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const pattern = await getPatternBySlug(slug);
    return {
      title: pattern ? `Modifier ${pattern.name}` : "Modèle introuvable",
      // Page d'édition : hors index, mais les liens restent suivis.
      robots: { index: false, follow: true },
    };
  } catch {
    return { title: "Modifier un modèle", robots: { index: false, follow: true } };
  }
}

function EditorSkeleton() {
  return (
    <div aria-hidden className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="panel p-5">
        <div className="h-9 w-72 animate-pulse rounded-lg bg-paper-deep" />
        <div className="mt-5 aspect-square w-full animate-pulse rounded-lg bg-paper-deep/60" />
      </div>
      <div className="space-y-5">
        <div className="panel h-64 animate-pulse" />
        <div className="panel h-96 animate-pulse" />
      </div>
    </div>
  );
}

async function EditPattern({ params }: PageProps) {
  await connection();
  const { slug } = await params;
  const pattern = await getPatternBySlug(slug);
  if (!pattern) notFound();

  return (
    <>
      <header className="mt-6 flex flex-col gap-4 border-b border-line pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow flex items-center gap-2">
            <span className="inline-block h-px w-6 bg-accent" />
            L&apos;atelier · modification
          </p>
          <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.2rem)] font-semibold leading-[1.03] tracking-[-0.025em]">
            {pattern.name}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-soft">
            Retouchez la grille perle à perle ou ajustez la fiche, puis enregistrez : la fiche publique
            et la grille de pose sont mises à jour aussitôt.
          </p>
        </div>
        <Link href={`/modeles/${pattern.slug}`} className="btn btn-outline btn-sm shrink-0">
          Voir la fiche publique
        </Link>
      </header>

      <div className="mt-8">
        <Editor initialPattern={pattern} />
      </div>
    </>
  );
}

export default function EditPatternPage({ params }: PageProps) {
  return (
    <div className="wrap py-8 md:py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-accent"
      >
        <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Toute la galerie
      </Link>

      <Suspense fallback={<EditorSkeleton />}>
        <EditPattern params={params} />
      </Suspense>
    </div>
  );
}
