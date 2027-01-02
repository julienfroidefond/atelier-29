import type { Metadata } from "next";
import type { Pattern, PatternSummary } from "./types";

/**
 * Référencement : URL de base, métadonnées partagées et graphes schema.org.
 * L'URL de production peut être surchargée par NEXT_PUBLIC_SITE_URL au build.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://atelier29.julienfroidefond.com").replace(
  /\/+$/,
  "",
);

export const SITE_NAME = "Atelier 29";
export const SITE_TITLE = "Atelier 29 — modèles de perles à repasser";
export const SITE_DESCRIPTION =
  "Galerie de modèles de perles à repasser en pixel art, sur grilles de dimensions libres : aperçu, grille de pose imprimable, éditeur en ligne et serveur MCP pour les agents.";
export const SITE_LOCALE = "fr_FR";
export const SITE_LANGUAGE = "fr-FR";
export const SITE_KEYWORDS = [
  "perles à repasser",
  "modèles perles à repasser",
  "perler beads",
  "pixel art",
  "grille pixel art",
  "patrons perles",
  "Hama",
  "Mard",
  "artisanat",
] as const;

export const OG_IMAGE_PATH = "/opengraph-image";
export const TWITTER_IMAGE_PATH = "/twitter-image";
export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const DEFAULT_OG_ALT = "Atelier 29 — modèles de perles à repasser en pixel art";
export const MODEL_OG_ALT = "Aperçu d'un modèle de perles à repasser — Atelier 29";

/** Référence absolue d'un chemin interne (ou renvoie une URL absolue telle quelle). */
export function absoluteUrl(path = "/"): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

/** Réduit les espaces et sauts de ligne pour une description de métadonnée. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Tronque proprement une description (espaces normalisés, coupure sur un mot). */
export function truncateText(text: string, maxLength = 160): string {
  const clean = collapseWhitespace(text);
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:!?]+$/u, "")}…`;
}

/** Description d'un modèle, avec repli si la fiche n'en a pas. */
export function patternDescription(pattern: Pick<Pattern, "name" | "description" | "width" | "height">, maxLength = 160): string {
  const fallback = `Modèle de perles à repasser « ${pattern.name} » sur grille ${pattern.width} × ${pattern.height} : aperçu, grille de pose numérotée et réalisation.`;
  return truncateText(pattern.description?.trim() || fallback, maxLength);
}

export interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
  /** Titre complet pour Open Graph / Twitter (par défaut : « titre · Atelier 29 »). */
  socialTitle?: string;
  type?: "website" | "article";
  /** Image sociale ; par défaut l'image générique d'Atelier 29. */
  image?: { url: string; alt: string; width?: number; height?: number };
  /** Image Twitter ; par défaut la même que l'image Open Graph. */
  twitterImage?: { url: string; alt: string };
  keywords?: readonly string[];
  robots?: Metadata["robots"];
}

/** Métadonnées complètes d'une page : canonical, Open Graph, Twitter et robots. */
export function pageMetadata(input: PageMetadataInput): Metadata {
  const canonical = absoluteUrl(input.path);
  const socialTitle = input.socialTitle ?? `${input.title} · ${SITE_NAME}`;
  const image = {
    url: input.image?.url ?? OG_IMAGE_PATH,
    alt: input.image?.alt ?? DEFAULT_OG_ALT,
    width: input.image?.width ?? OG_IMAGE_SIZE.width,
    height: input.image?.height ?? OG_IMAGE_SIZE.height,
  };
  const twitterImage =
    input.twitterImage ??
    (input.image
      ? { url: input.image.url, alt: input.image.alt }
      : { url: TWITTER_IMAGE_PATH, alt: DEFAULT_OG_ALT });

  return {
    title: input.title,
    description: input.description,
    ...(input.keywords ? { keywords: [...input.keywords] } : {}),
    alternates: { canonical },
    openGraph: {
      type: input.type ?? "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      url: canonical,
      title: socialTitle,
      description: input.description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description: input.description,
      images: [twitterImage],
    },
    ...(input.robots ? { robots: input.robots } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/*  Données structurées (schema.org)                                          */
/* -------------------------------------------------------------------------- */

function isoDate(value: string): string | undefined {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function organizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/icon.svg"),
      width: 64,
      height: 64,
    },
  };
}

export function websiteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: "Atelier 29 — perles à repasser",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: SITE_LANGUAGE,
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

export function collectionPageJsonLd(
  patterns: ReadonlyArray<Pick<PatternSummary, "slug" | "name">>,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${SITE_URL}/#galerie`,
    name: "Galerie de modèles de perles à repasser",
    description: SITE_DESCRIPTION,
    url: absoluteUrl("/"),
    inLanguage: SITE_LANGUAGE,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: {
      "@type": "ItemList",
      name: "Modèles de perles à repasser",
      numberOfItems: patterns.length,
      itemListElement: patterns.map((pattern, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: absoluteUrl(`/modeles/${pattern.slug}`),
        name: pattern.name,
      })),
    },
  };
}

export function visualArtworkJsonLd(pattern: Pattern): Record<string, unknown> {
  const url = absoluteUrl(`/modeles/${pattern.slug}`);
  const created = isoDate(pattern.createdAt);
  const modified = isoDate(pattern.updatedAt);
  return {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    "@id": `${url}#oeuvre`,
    name: pattern.name,
    description: patternDescription(pattern, 300),
    url,
    image: absoluteUrl(`/modeles/${pattern.slug}/opengraph-image`),
    inLanguage: SITE_LANGUAGE,
    artform: "Pixel art",
    artMedium: "Perles à repasser",
    width: { "@type": "QuantitativeValue", value: pattern.width, unitText: "perles" },
    height: { "@type": "QuantitativeValue", value: pattern.height, unitText: "perles" },
    ...(created ? { dateCreated: created } : {}),
    ...(modified ? { dateModified: modified } : {}),
    keywords: [pattern.name, ...pattern.tags].join(", "),
    isPartOf: { "@id": `${SITE_URL}/#website` },
    creator: { "@id": `${SITE_URL}/#organization` },
    mainEntityOfPage: url,
  };
}

export function breadcrumbJsonLd(items: ReadonlyArray<{ name: string; path?: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.path ? { item: absoluteUrl(item.path) } : {}),
    })),
  };
}

/** Sérialise un graphe JSON-LD sans permettre la fermeture prématurée de la balise script. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
