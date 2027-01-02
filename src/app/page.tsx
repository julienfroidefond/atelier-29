import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, ArrowUpRight, LayoutGrid, PencilRuler, Plug, Printer } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { PatternGallery } from "@/components/PatternGallery";
import { PixelArt } from "@/components/PixelArt";
import { listPatternCards, type PatternCardData } from "@/lib/repository";
import {
  SITE_DESCRIPTION,
  SITE_TITLE,
  collectionPageJsonLd,
  pageMetadata,
} from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  // Le template de titre du layout ne s'applique pas à la page du même segment : on met le suffixe ici.
  title: "Modèles de perles à repasser en pixel art · Atelier 29",
  description: SITE_DESCRIPTION,
  path: "/",
  socialTitle: SITE_TITLE,
});

async function getCards(): Promise<PatternCardData[]> {
  await connection();
  return listPatternCards();
}

async function GalleryJsonLd() {
  const patterns = await getCards();
  return <JsonLd data={collectionPageJsonLd(patterns)} />;
}

async function HeroShowcase() {
  const patterns = await getCards();
  const featured = patterns[0];

  if (!featured) {
    return (
      <div className="dot-paper flex aspect-square items-center justify-center rounded-[1.5rem] border border-line p-8 text-center">
        <p className="max-w-[16rem] font-display text-xl text-ink-soft">
          La galerie attend son premier modèle.
        </p>
      </div>
    );
  }

  return (
    <div className="relative pb-10 sm:pb-6 sm:pr-4">
      <div className="dot-paper relative aspect-square overflow-hidden rounded-[1.5rem] border border-line">
        <span className="absolute left-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-line bg-card/90 px-3 py-1 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-soft">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" /> À la une
        </span>
        <div className="absolute inset-0 flex items-center justify-center p-7 sm:p-10">
          <div className="w-full max-w-[330px] -rotate-[1.5deg] rounded-xl border border-line bg-card p-5 shadow-[0_28px_45px_-24px_rgba(31,28,25,0.45)] sm:p-7">
            <PixelArt
              cells={featured.cells}
              label={`Aperçu du modèle ${featured.name}`}
              className="h-auto w-full [filter:drop-shadow(0_8px_10px_rgba(31,28,25,0.16))]"
            />
          </div>
        </div>
        <span className="absolute bottom-[30%] right-5 hidden h-9 w-9 rotate-12 rounded-full border border-line bg-paper-deep shadow-sm sm:block" aria-hidden>
          <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/80" />
        </span>
      </div>

      <div className="panel absolute bottom-0 left-3 right-3 z-10 flex items-center justify-between gap-4 p-4 sm:left-auto sm:right-0 sm:max-w-[19rem] sm:p-5">
        <div className="min-w-0">
          <p className="eyebrow">Le modèle du moment</p>
          <p className="mt-1 truncate font-display text-lg font-semibold leading-tight">{featured.name}</p>
          <p className="mt-1 font-mono text-[0.64rem] uppercase tracking-[0.08em] text-ink-faint">
            {featured.beads} perles · {featured.colors} teintes
          </p>
        </div>
        <Link
          href={`/modeles/${featured.slug}`}
          aria-label={`Voir la fiche de ${featured.name}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-card transition-colors hover:bg-accent"
        >
          <ArrowUpRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

function HeroShowcaseSkeleton() {
  return (
    <div className="pb-10 sm:pb-6 sm:pr-4" aria-hidden>
      <div className="dot-paper aspect-square animate-pulse rounded-[1.5rem] border border-line" />
    </div>
  );
}

async function GallerySection() {
  const patterns = await getCards();
  return <PatternGallery patterns={patterns} />;
}

function GallerySkeleton() {
  return (
    <div aria-hidden>
      <div className="h-16 animate-pulse border-y border-line bg-paper-deep/40" />
      <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="panel overflow-hidden">
            <div className="dot-paper aspect-[5/4] animate-pulse" />
            <div className="space-y-3 p-5">
              <div className="h-5 w-2/3 animate-pulse rounded bg-paper-deep" />
              <div className="h-3 w-full animate-pulse rounded bg-paper-deep" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-paper-deep" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const STEPS = [
  {
    number: "01",
    title: "Choisissez un modèle",
    icon: LayoutGrid,
    text: "Parcourez la galerie et repérez le dessin qui vous plaît. Chaque fiche affiche l'aperçu, le nombre de perles et les teintes nécessaires.",
  },
  {
    number: "02",
    title: "Posez perle à perle",
    icon: Printer,
    text: "Suivez la grille de pose numérotée : codes couleurs dans chaque case, repères tous les 5 rangs, légende et comptage. Sur l'écran ou imprimée en A4.",
  },
  {
    number: "03",
    title: "Créez à votre tour",
    icon: PencilRuler,
    text: "Dessinez votre modèle dans l'atelier, ou confiez-le à un agent connecté au serveur MCP : il compose la grille et l'ajoute à la galerie pour vous.",
  },
];

export default function HomePage() {
  return (
    <>
      <Suspense fallback={null}>
        <GalleryJsonLd />
      </Suspense>
      {/* ------------------------------------------------------------------ */}
      {/*  Héros                                                             */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="wrap relative grid items-center gap-12 py-12 md:grid-cols-[1.08fr_0.92fr] md:py-16 lg:gap-16 lg:py-20">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <span className="inline-block h-px w-7 bg-accent" />
              Perles à repasser · grilles libres
            </p>
            <h1 className="mt-5 font-display text-[clamp(2.5rem,6.2vw,4.6rem)] font-semibold leading-[0.98] tracking-[-0.03em]">
              Des perles, une grille,
              <br />
              <span className="text-accent">tout un bestiaire.</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-ink-soft sm:text-[1.05rem]">
              Atelier 29 rassemble des modèles de perles à repasser en pixel art, prêts à poser :
              un aperçu fidèle, une grille numérotée à imprimer, et un atelier pour dessiner les vôtres.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="#galerie" className="btn btn-accent">
                Parcourir la galerie <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </a>
              <Link href="/atelier" className="btn btn-outline">
                Composer un modèle
              </Link>
            </div>

            <ul className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-faint">
              <li>40 teintes</li>
              <li aria-hidden className="h-1 w-1 rounded-full bg-line-strong" />
              <li>Impression A4</li>
              <li aria-hidden className="h-1 w-1 rounded-full bg-line-strong" />
              <li>Export PNG</li>
              <li aria-hidden className="h-1 w-1 rounded-full bg-line-strong" />
              <li className="inline-flex items-center gap-1.5">
                <Plug aria-hidden className="h-3 w-3" /> Serveur MCP
              </li>
            </ul>

            <p className="mt-6 text-sm text-ink-soft">
              Vous utilisez un agent ?{" "}
              <Link
                href="/mcp"
                className="font-medium text-ink underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent"
              >
                Connectez-le au serveur MCP
              </Link>{" "}
              pour ajouter des modèles en quelques mots.
            </p>
          </div>

          <Suspense fallback={<HeroShowcaseSkeleton />}>
            <HeroShowcase />
          </Suspense>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/*  Galerie                                                           */}
      {/* ------------------------------------------------------------------ */}
      <section id="galerie" className="wrap scroll-mt-24 py-12 md:py-16">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">La galerie</p>
            <h2 className="mt-2 font-display text-[clamp(1.9rem,4vw,2.8rem)] font-semibold leading-tight tracking-[-0.02em]">
              Choisissez votre prochain modèle
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-ink-soft sm:text-right">
            Chaque fiche donne l&apos;aperçu du dessin et la grille de pose complète, prête à suivre
            perle à perle.
          </p>
        </div>

        <Suspense fallback={<GallerySkeleton />}>
          <GallerySection />
        </Suspense>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/*  Méthode                                                           */}
      {/* ------------------------------------------------------------------ */}
      <section className="wrap py-12 md:py-16">
        <div className="grid gap-10 rounded-[1.6rem] border border-line bg-card/70 p-6 sm:p-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14 lg:p-12">
          <div>
            <p className="eyebrow">La méthode</p>
            <h2 className="mt-2 font-display text-[clamp(1.9rem,3.6vw,2.6rem)] font-semibold leading-tight tracking-[-0.02em]">
              Du modèle à la plaque, en trois temps
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-soft">
              Pas de compte, pas de détour : une grille, une légende, et le plaisir de voir le dessin
              prendre forme perle après perle.
            </p>
            <Link href="/mcp" className="btn btn-outline btn-sm mt-6">
              <Plug aria-hidden className="h-3.5 w-3.5" /> Configurer le serveur MCP
            </Link>
          </div>

          <ol className="grid gap-5 sm:grid-cols-3 sm:gap-6">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li key={step.number} className="flex flex-col border-t-2 border-ink pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[0.7rem] tracking-[0.14em] text-accent">{step.number}</span>
                    <Icon aria-hidden className="h-4 w-4 text-ink-soft" />
                  </div>
                  <h3 className="mt-3 font-display text-xl font-semibold leading-tight">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{step.text}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/*  Appel à l'action                                                  */}
      {/* ------------------------------------------------------------------ */}
      <section className="wrap pb-8 pt-4">
        <div className="relative overflow-hidden rounded-[1.6rem] bg-ink px-6 py-10 text-[#fbf7ef] sm:px-10 sm:py-12 lg:px-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[18px] border-[#cf3a2b]/80"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-20 right-32 h-36 w-36 rounded-full border-[10px] border-[#f0e4cb]/20"
          />
          <div className="relative max-w-xl">
            <p className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-[#f3b1a6]">L&apos;atelier est ouvert</p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,4vw,2.7rem)] font-semibold leading-tight tracking-[-0.02em]">
              Une idée en tête ? Dessinez-la perle à perle.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#fbf7ef]/75 sm:text-base">
              Crayon, gomme, pot de peinture et pipette : l&apos;éditeur s&apos;adapte à toutes les tailles de grille,
              et votre modèle rejoint aussitôt la galerie.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/atelier" className="btn btn-accent">
                Ouvrir l&apos;atelier <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/mcp"
                className="btn border border-[#fbf7ef]/30 bg-transparent text-[#fbf7ef] hover:border-[#fbf7ef]/80"
              >
                Passer par un agent
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
