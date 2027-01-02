import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { DM_Sans, Fraunces, IBM_Plex_Mono } from "next/font/google";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PageTracker } from "@/components/PageTracker";
import {
  DEFAULT_OG_ALT,
  OG_IMAGE_PATH,
  OG_IMAGE_SIZE,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_LOCALE,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  TWITTER_IMAGE_PATH,
  organizationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: [...SITE_KEYWORDS],
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    url: SITE_URL,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_PATH,
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        alt: DEFAULT_OG_ALT,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: TWITTER_IMAGE_PATH, alt: DEFAULT_OG_ALT }],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#f4eee2",
  colorScheme: "light",
};

const NAV_LINKS = [
  { href: "/", label: "Galerie" },
  { href: "/atelier", label: "L'atelier" },
  { href: "/mcp", label: "Serveur MCP" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${fraunces.variable} ${dmSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <JsonLd data={[websiteJsonLd(), organizationJsonLd()]} />
        <Suspense fallback={null}>
          <PageTracker />
        </Suspense>
        <header className="no-print sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-md">
          <div className="wrap flex h-16 items-center justify-between gap-2 sm:gap-4">
            <Link href="/" className="group flex shrink-0 items-center gap-2.5" aria-label="Atelier 29 — accueil">
              <span
                aria-hidden
                className="relative flex h-7 w-7 items-center justify-center rounded-full bg-accent shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)] transition-transform group-hover:-rotate-12"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-paper" />
              </span>
              <span className="hidden font-display text-[1.2rem] font-semibold leading-none tracking-tight min-[350px]:inline sm:text-[1.35rem]">
                Atelier <span className="text-accent">29</span>
              </span>
            </Link>

            <nav aria-label="Navigation principale" className="flex items-center gap-0.5 sm:gap-2">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-1.5 py-2 font-mono text-[0.62rem] uppercase tracking-[0.06em] text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink sm:px-3 sm:text-[0.7rem] sm:tracking-[0.1em]"
                >
                  {link.label}
                </Link>
              ))}
              <Link href="/atelier" className="btn btn-ink btn-sm ml-1 hidden sm:inline-flex">
                Nouveau modèle
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print mt-20 border-t border-line bg-paper-deep/50">
          <div className="wrap grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="relative flex h-6 w-6 items-center justify-center rounded-full bg-accent">
                  <span className="h-2 w-2 rounded-full bg-paper" />
                </span>
                <span className="font-display text-xl font-semibold leading-none">
                  Atelier <span className="text-accent">29</span>
                </span>
              </div>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-soft">
                Des modèles de perles à repasser en pixel art, sur grilles de dimensions libres, du mini motif au grand tableau.
                Une grille de pose numérotée, une légende de couleurs, et c&apos;est tout ce qu&apos;il faut
                pour se mettre à l&apos;ouvrage.
              </p>
            </div>

            <div>
              <p className="eyebrow">Explorer</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link className="text-ink-soft transition-colors hover:text-accent" href="/">
                    La galerie
                  </Link>
                </li>
                <li>
                  <Link className="text-ink-soft transition-colors hover:text-accent" href="/atelier">
                    Composer un modèle
                  </Link>
                </li>
                <li>
                  <Link className="text-ink-soft transition-colors hover:text-accent" href="/mcp">
                    Serveur MCP &amp; API
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="eyebrow">Formats</p>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-soft">
                <li>Grilles de dimensions libres, jusqu&apos;à 256 × 256</li>
                <li>40 teintes numérotées de 01 à 40</li>
                <li>Impression A4 &amp; export PNG</li>
              </ul>
            </div>
          </div>
          <div className="border-t border-line/70">
            <div className="wrap flex flex-wrap items-center justify-between gap-2 py-5 font-mono text-[0.66rem] uppercase tracking-[0.12em] text-ink-faint">
              <span>Atelier 29 — fait main, posé perle à perle</span>
              <span>Grilles libres</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
