import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { PatternCreations } from "@/components/PatternCreations";
import { PatternTagList } from "@/components/PatternTagList";
import { PatternViewer } from "@/components/PatternViewer";
import { PrintSheet } from "@/components/PrintSheet";
import { listPatternComments } from "@/lib/comments";
import { getPatternBySlug } from "@/lib/repository";
import {
  OG_IMAGE_SIZE,
  breadcrumbJsonLd,
  pageMetadata,
  patternDescription,
  visualArtworkJsonLd,
} from "@/lib/seo";

type PageProps = {
  params: Promise<{ slug: string }>;
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const pattern = await getPatternBySlug(slug);
    if (!pattern) {
      return { title: "Modèle introuvable", robots: { index: false, follow: false } };
    }
    const basePath = `/modeles/${pattern.slug}`;
    const imageAlt = `Aperçu du modèle ${pattern.name} — grille ${pattern.width} × ${pattern.height}`;
    return pageMetadata({
      title: pattern.name,
      description: patternDescription(pattern, 160),
      path: basePath,
      type: "article",
      image: {
        url: `${basePath}/opengraph-image`,
        alt: imageAlt,
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
      },
      twitterImage: { url: `${basePath}/twitter-image`, alt: imageAlt },
      keywords: [pattern.name, ...pattern.tags, "perles à repasser", "pixel art"],
    });
  } catch {
    return { title: "Modèle", robots: { index: false, follow: true } };
  }
}

function DetailSkeleton() {
  return (
    <div aria-hidden>
      <div className="h-4 w-36 animate-pulse rounded bg-paper-deep" />
      <div className="mt-6 h-12 w-2/3 max-w-lg animate-pulse rounded bg-paper-deep" />
      <div className="mt-4 h-4 w-full max-w-xl animate-pulse rounded bg-paper-deep" />
      <div className="mt-8 flex gap-2">
        <div className="h-11 w-36 animate-pulse rounded-xl bg-paper-deep" />
        <div className="h-11 w-40 animate-pulse rounded-xl bg-paper-deep" />
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="dot-paper aspect-[4/3] animate-pulse rounded-[1.4rem] border border-line" />
        <div className="panel h-80 animate-pulse" />
      </div>
    </div>
  );
}

async function PatternDetail({ params }: PageProps) {
  await connection();
  const { slug } = await params;
  const [pattern, comments] = await Promise.all([getPatternBySlug(slug), listPatternComments(slug)]);
  if (!pattern) notFound();

  const updatedAt = formatDate(pattern.updatedAt);

  return (
    <>
      <JsonLd
        data={[
          visualArtworkJsonLd(pattern),
          breadcrumbJsonLd([{ name: "Accueil", path: "/" }, { name: pattern.name }]),
        ]}
      />
      <article className="no-print">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-accent"
        >
          <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Toute la galerie
        </Link>

        <header className="mt-6 border-b border-line pb-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <div className="max-w-2xl">
              <p className="eyebrow flex items-center gap-2">
                <span className="inline-block h-px w-6 bg-accent" />
                Modèle · grille {pattern.width} × {pattern.height}
              </p>
              <h1 className="mt-3 font-display text-[clamp(2.2rem,5vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.025em]">
                {pattern.name}
              </h1>
              {pattern.description ? (
                <p className="mt-4 text-base leading-relaxed text-ink-soft">{pattern.description}</p>
              ) : null}
              {pattern.tags.length > 0 ? (
                <PatternTagList
                  tags={pattern.tags}
                  limit={4}
                  className="mt-4 flex flex-wrap gap-1.5"
                />
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-2 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-faint lg:flex-col lg:items-end lg:gap-1.5 lg:text-right">
              {updatedAt ? <span>Dernière retouche · {updatedAt}</span> : null}
              <span>Réf. /modeles/{pattern.slug}</span>
            </div>
          </div>
        </header>

        <div className="mt-8">
          <PatternViewer pattern={pattern} />
        </div>

        <section
          id="realisations"
          aria-labelledby="realisations-title"
          className="no-print mt-14 border-t border-line pt-10"
        >
          <div className="max-w-2xl">
            <p className="eyebrow flex items-center gap-2">
              <span className="inline-block h-px w-6 bg-accent" />
              Vos réalisations
            </p>
            <h2
              id="realisations-title"
              className="mt-3 font-display text-[clamp(2rem,4vw,2.8rem)] font-semibold leading-[1.04] tracking-[-0.02em]"
            >
              Un mot, une photo, une version posée
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-soft">
              Partagez votre commentaire ou les photos de votre modèle terminé. Chaque réalisation
              rejoint la fiche de ce modèle.
            </p>
          </div>
          <PatternCreations key={pattern.slug} slug={pattern.slug} initialComments={comments} />
        </section>
      </article>

      <PrintSheet pattern={pattern} />
    </>
  );
}

export default function PatternPage({ params }: PageProps) {
  return (
    <div className="wrap py-8 md:py-10">
      <Suspense fallback={<DetailSkeleton />}>
        <PatternDetail params={params} />
      </Suspense>
    </div>
  );
}
