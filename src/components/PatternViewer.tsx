"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Download, Grid3x3, PencilRuler, Printer } from "lucide-react";
import { BeadGrid } from "@/components/BeadGrid";
import { PixelArt } from "@/components/PixelArt";
import { analyzeCells, getGridDimensions } from "@/lib/grid";
import { contrastText, getBeadColor } from "@/lib/palette";
import { BEAD_DIAMETER_MM, formatPhysicalSize } from "@/lib/pattern-size";
import type { Pattern } from "@/lib/types";

interface PatternViewerProps {
  pattern: Pattern;
}

type ViewMode = "apercu" | "grille";

export function PatternViewer({ pattern }: PatternViewerProps) {
  const [mode, setMode] = useState<ViewMode>("apercu");
  const [showCodes, setShowCodes] = useState(true);
  const [exported, setExported] = useState(false);

  const analysis = useMemo(() => analyzeCells(pattern.cells), [pattern.cells]);
  const { width, height } = useMemo(() => getGridDimensions(pattern.cells), [pattern.cells]);
  const physicalSize = formatPhysicalSize(width, height);

  const downloadPng = () => {
    const scale = 28;
    const canvasWidth = Math.max(1, width) * scale;
    const canvasHeight = Math.max(1, height) * scale;
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#FBF7EF";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const code = pattern.cells[y]?.[x];
        if (!code) continue;
        const color = getBeadColor(code);
        if (!color) continue;
        ctx.fillStyle = color.hex;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }

    const triggerDownload = (href: string, revoke: boolean) => {
      const link = document.createElement("a");
      link.href = href;
      link.download = `${pattern.slug}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      if (revoke) URL.revokeObjectURL(href);
    };

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) return;
        triggerDownload(URL.createObjectURL(blob), true);
      }, "image/png");
    } else {
      triggerDownload(canvas.toDataURL("image/png"), false);
    }
    setExported(true);
    window.setTimeout(() => setExported(false), 2200);
  };

  return (
    <div>
      {/* Barre d'outils -------------------------------------------------- */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Affichage du modèle">
          <button
            type="button"
            role="tab"
            id="tab-apercu"
            aria-selected={mode === "apercu"}
            aria-controls="panel-apercu"
            onClick={() => setMode("apercu")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 font-mono text-[0.7rem] uppercase tracking-[0.1em] transition-colors ${
              mode === "apercu" ? "bg-ink text-card" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Grid3x3 aria-hidden className="h-3.5 w-3.5" /> Aperçu
          </button>
          <button
            type="button"
            role="tab"
            id="tab-grille"
            aria-selected={mode === "grille"}
            aria-controls="panel-grille"
            onClick={() => setMode("grille")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 font-mono text-[0.7rem] uppercase tracking-[0.1em] transition-colors ${
              mode === "grille" ? "bg-ink text-card" : "text-ink-soft hover:text-ink"
            }`}
          >
            <PencilRuler aria-hidden className="h-3.5 w-3.5" /> Grille de pose
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => window.print()} className="btn btn-outline btn-sm">
            <Printer aria-hidden className="h-3.5 w-3.5" /> Imprimer
          </button>
          <button type="button" onClick={downloadPng} className="btn btn-outline btn-sm">
            {exported ? <Check aria-hidden className="h-3.5 w-3.5 text-green" /> : <Download aria-hidden className="h-3.5 w-3.5" />}
            {exported ? "PNG téléchargé" : "Télécharger le PNG"}
          </button>
          <Link href={`/atelier/${pattern.slug}`} className="btn btn-ink btn-sm">
            <PencilRuler aria-hidden className="h-3.5 w-3.5" /> Modifier
          </Link>
        </div>
      </div>

      {/* Contenu --------------------------------------------------------- */}
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div>
          {mode === "apercu" ? (
            <section
              id="panel-apercu"
              role="tabpanel"
              aria-labelledby="tab-apercu"
              className="dot-paper rounded-[1.4rem] border border-line p-5 sm:p-10"
            >
              <div className="mx-auto flex max-w-[540px] -rotate-[0.6deg] items-center justify-center rounded-2xl border border-line bg-card p-5 shadow-[0_30px_50px_-30px_rgba(31,28,25,0.5)] sm:p-9">
                <PixelArt
                  cells={pattern.cells}
                  label={`Aperçu du modèle ${pattern.name}`}
                  className="h-auto w-full [filter:drop-shadow(0_6px_8px_rgba(31,28,25,0.14))]"
                />
              </div>
              <p className="mt-6 text-center font-mono text-[0.66rem] uppercase tracking-[0.12em] text-ink-soft">
                Aperçu du modèle · {width} × {height} perles
              </p>
            </section>
          ) : (
            <section
              id="panel-grille"
              role="tabpanel"
              aria-labelledby="tab-grille"
              className="panel p-4 sm:p-7"
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-semibold leading-tight">Grille de pose</h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                    Chaque case porte le code de sa perle. Les traits foncés marquent les repères de 5.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 font-mono text-[0.66rem] uppercase tracking-[0.08em] text-ink-soft transition-colors hover:text-ink">
                  <input
                    type="checkbox"
                    checked={showCodes}
                    onChange={(event) => setShowCodes(event.target.checked)}
                    className="h-3.5 w-3.5 accent-[#cf3a2b]"
                  />
                  Afficher les codes
                </label>
              </div>
              <BeadGrid cells={pattern.cells} showCodes={showCodes} />
            </section>
          )}
        </div>

        {/* Légende et comptage ------------------------------------------- */}
        <aside className="no-print panel overflow-hidden lg:sticky lg:top-24">
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line bg-paper/60 text-center">
            <div className="px-2 py-4">
              <p className="font-display text-2xl font-semibold leading-none">{analysis.beads}</p>
              <p className="mt-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-faint">Perles</p>
            </div>
            <div className="px-2 py-4">
              <p className="font-display text-2xl font-semibold leading-none">{analysis.colors}</p>
              <p className="mt-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-faint">Teintes</p>
            </div>
            <div className="px-2 py-4">
              <p className="font-display text-xl font-semibold leading-none">{width}×{height}</p>
              <p className="mt-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-faint">Grille</p>
            </div>
          </div>

          <div className="border-b border-line bg-paper/40 px-5 py-3.5 text-center">
            <p className="font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-faint">
              Taille estimée de la pièce
            </p>
            <p className="mt-1.5 font-display text-xl font-semibold leading-none">≈ {physicalSize}</p>
            <p className="mt-1 text-[0.68rem] text-ink-faint">
              perles de {BEAD_DIAMETER_MM} mm de diamètre
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="eyebrow">Légende des couleurs</h2>
              <span className="font-mono text-[0.62rem] text-ink-faint">Qté</span>
            </div>
            <ul className="mt-4 space-y-2.5">
              {analysis.usage.map((bead) => (
                <li key={bead.code} className="flex items-center gap-2.5" title={`${bead.name} — ${bead.hex}`}>
                  <span
                    className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-ink/15 font-mono text-[0.64rem] font-semibold"
                    style={{ backgroundColor: bead.hex, color: contrastText(bead.hex) }}
                  >
                    {bead.code}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{bead.name}</span>
                  <span className="font-mono text-[0.68rem] tabular-nums text-ink-soft">{bead.count}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 border-t border-line/80 pt-4 text-xs leading-relaxed text-ink-soft">
              Les codes renvoient à la palette de 40 teintes de l&apos;atelier. Prévoyez une marge
              d&apos;une ou deux perles par teinte pour les imprévus.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
