"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { ImageUp, Loader2, RefreshCw, X } from "lucide-react";
import { contrastText } from "@/lib/palette";
import { MAX_GRID_HEIGHT, MAX_GRID_WIDTH, type Cells } from "@/lib/types";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES =
  "image/jpeg,image/png,image/gif,image/webp,image/avif,image/heic,image/heif,image/tiff";
const MAX_PALETTE_PREVIEW = 8;

type ImageFit = "contain" | "cover" | "fill";
type BackgroundMode = "keep" | "auto" | "custom";

interface ImportOptions {
  width: string;
  height: string;
  fit: ImageFit;
  backgroundMode: BackgroundMode;
  backgroundHex: string;
  backgroundTolerance: string;
  maxColors: string;
  dithering: boolean;
  trim: boolean;
}

const DEFAULT_OPTIONS: ImportOptions = {
  width: "48",
  height: "",
  fit: "contain",
  backgroundMode: "keep",
  backgroundHex: "#ffffff",
  backgroundTolerance: "12",
  maxColors: "16",
  dithering: false,
  trim: true,
};

interface ImportPaletteEntry {
  code: string;
  name: string;
  hex: string;
  count: number;
}

interface ConversionResult {
  cells: Cells;
  notes: string[];
  source: { width: number; height: number; format: string };
  grid: { width: number; height: number; size: string };
  beads: number;
  colors: number;
  palette: ImportPaletteEntry[];
  preview: {
    dataUrl: string;
    width: number;
    height: number;
    scale: number;
    mimeType: string;
  };
}

export interface ImportedGridSummary {
  width: number;
  height: number;
  beads: number;
  colors: number;
}

interface ImageImportDialogProps {
  open: boolean;
  hasExistingArtwork: boolean;
  onClose: () => void;
  onApply: (cells: Cells, summary: ImportedGridSummary) => void;
}

function integerIssue(
  raw: string,
  label: string,
  min: number,
  max: number,
  optional = false,
): string | null {
  const value = raw.trim();
  if (!value) {
    return optional ? null : `${label} : indiquez un entier entre ${min} et ${max}.`;
  }
  const number = Number(value);
  if (!/^-?\d+$/.test(value) || !Number.isInteger(number) || number < min || number > max) {
    return `${label} : entier entre ${min} et ${max}.`;
  }
  return null;
}

function validateOptions(options: ImportOptions): string | null {
  return (
    integerIssue(options.width, "Largeur", 1, MAX_GRID_WIDTH) ??
    integerIssue(options.height, "Hauteur", 1, MAX_GRID_HEIGHT, true) ??
    integerIssue(options.maxColors, "Teintes", 1, 40) ??
    integerIssue(options.backgroundTolerance, "Tolérance", 0, 50)
  );
}

function buildFormData(file: File, options: ImportOptions): FormData {
  const form = new FormData();
  form.append("image", file);
  form.append("width", String(Number(options.width)));
  if (options.height.trim()) form.append("height", String(Number(options.height)));
  form.append("fit", options.fit);
  form.append(
    "background",
    options.backgroundMode === "custom" ? options.backgroundHex : options.backgroundMode,
  );
  if (options.backgroundMode !== "keep") {
    form.append("backgroundTolerance", String(Number(options.backgroundTolerance)));
  }
  form.append("maxColors", String(Number(options.maxColors)));
  form.append("dithering", String(options.dithering));
  form.append("trim", String(options.trim));
  return form;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

export function ImageImportDialog({
  open,
  hasExistingArtwork,
  onClose,
  onApply,
}: ImageImportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [options, setOptions] = useState<ImportOptions>(DEFAULT_OPTIONS);
  const [file, setFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [resultKey, setResultKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const optionsKey = useMemo(() => JSON.stringify(options), [options]);
  const issue = useMemo(() => validateOptions(options), [options]);
  const resultStale = result !== null && resultKey !== optionsKey;
  const canConvert = Boolean(file) && !issue && !converting;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const sourceUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    if (!sourceUrl) return;
    return () => URL.revokeObjectURL(sourceUrl);
  }, [sourceUrl]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const handleClose = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setFile(null);
    setResult(null);
    setResultKey(null);
    setError(null);
    setConverting(false);
    setOptions(DEFAULT_OPTIONS);
    if (fileInputRef.current) fileInputRef.current.value = "";
    onClose();
  };

  const updateOption = <K extends keyof ImportOptions>(key: K, value: ImportOptions[K]) => {
    setOptions((previous) => ({ ...previous, [key]: value }));
    setError(null);
  };

  const runConversion = async (targetFile: File, targetOptions: ImportOptions) => {
    const validation = validateOptions(targetOptions);
    if (validation) {
      setError(validation);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setConverting(true);
    setError(null);
    setResult(null);
    setResultKey(null);

    try {
      const response = await fetch("/api/convert-image", {
        method: "POST",
        body: buildFormData(targetFile, targetOptions),
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as
        | (ConversionResult & { error?: string })
        | null;
      if (controller.signal.aborted) return;
      if (!response.ok || !data || !Array.isArray(data.cells)) {
        setError(data?.error ?? "La conversion a échoué. Réessayez avec une autre image.");
        return;
      }
      setResult(data);
      setResultKey(JSON.stringify(targetOptions));
    } catch (caught) {
      if (controller.signal.aborted || (caught instanceof DOMException && caught.name === "AbortError")) {
        return;
      }
      setError("Impossible de joindre le serveur pour convertir l'image. Vérifiez votre connexion et réessayez.");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setConverting(false);
      }
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!nextFile) return;
    if (nextFile.type && !nextFile.type.startsWith("image/")) {
      setError("Ce fichier n'est pas une image.");
      return;
    }
    if (nextFile.size === 0) {
      setError("Le fichier image est vide.");
      return;
    }
    if (nextFile.size > MAX_FILE_BYTES) {
      setError("L'image dépasse la taille maximale de 10 Mo.");
      return;
    }
    setFile(nextFile);
    setError(null);
    void runConversion(nextFile, options);
  };

  const handleApply = () => {
    if (!result || resultStale) return;
    onApply(result.cells, {
      width: result.grid.width,
      height: result.grid.height,
      beads: result.beads,
      colors: result.colors,
    });
    handleClose();
  };

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) handleClose();
  };

  const convertLabel = converting
    ? "Conversion…"
    : resultStale
      ? "Actualiser l'aperçu"
      : error && file
        ? "Réessayer"
        : "Convertir l'image";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="image-import-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClick={handleBackdropClick}
      className="m-auto w-[min(52rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-line bg-card p-0 text-ink shadow-[0_30px_80px_-30px_rgba(31,28,25,0.7)] backdrop:bg-ink/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <ImageUp aria-hidden className="h-3.5 w-3.5" />
              Importer une image
            </p>
            <h2
              id="image-import-title"
              className="mt-1.5 font-display text-[clamp(1.4rem,3vw,1.8rem)] font-semibold leading-tight tracking-[-0.02em]"
            >
              Convertir en grille de perles
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer"
            className="btn btn-ghost btn-icon btn-sm shrink-0"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        </header>

        <div className="grid gap-5 overflow-y-auto px-5 py-5 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <label
              htmlFor="image-import-file"
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-paper/60 px-4 py-5 text-center transition-colors hover:border-ink hover:bg-paper focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/10"
            >
              <ImageUp aria-hidden className="h-5 w-5 text-ink-soft" />
              <span className="max-w-full break-words text-sm font-medium leading-snug text-ink">
                {file ? file.name : "Choisir une image"}
              </span>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-ink-faint">
                {file
                  ? `${formatFileSize(file.size)} · cliquez pour changer`
                  : "JPEG, PNG, WebP, GIF, AVIF ou TIFF · 10 Mo max"}
              </span>
              <input
                ref={fileInputRef}
                id="image-import-file"
                type="file"
                accept={ACCEPTED_TYPES}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="image-import-width" className="field-label">
                  Largeur
                </label>
                <input
                  id="image-import-width"
                  type="number"
                  min={1}
                  max={MAX_GRID_WIDTH}
                  value={options.width}
                  onChange={(event) => updateOption("width", event.target.value)}
                  className="field mt-1.5"
                />
              </div>
              <div>
                <label htmlFor="image-import-height" className="field-label">
                  Hauteur <span className="normal-case tracking-normal text-ink-faint">(auto)</span>
                </label>
                <input
                  id="image-import-height"
                  type="number"
                  min={1}
                  max={MAX_GRID_HEIGHT}
                  placeholder="Auto"
                  value={options.height}
                  onChange={(event) => updateOption("height", event.target.value)}
                  className="field mt-1.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="image-import-fit" className="field-label">
                  Ajustement
                </label>
                <select
                  id="image-import-fit"
                  value={options.fit}
                  onChange={(event) => updateOption("fit", event.target.value as ImageFit)}
                  className="field mt-1.5"
                >
                  <option value="contain">Contain (marges)</option>
                  <option value="cover">Cover (recadre)</option>
                  <option value="fill">Fill (étire)</option>
                </select>
              </div>
              <div>
                <label htmlFor="image-import-colors" className="field-label">
                  Teintes max
                </label>
                <input
                  id="image-import-colors"
                  type="number"
                  min={1}
                  max={40}
                  value={options.maxColors}
                  onChange={(event) => updateOption("maxColors", event.target.value)}
                  className="field mt-1.5"
                />
              </div>
            </div>

            <div>
              <label htmlFor="image-import-background" className="field-label">
                Fond
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <select
                  id="image-import-background"
                  value={options.backgroundMode}
                  onChange={(event) =>
                    updateOption("backgroundMode", event.target.value as BackgroundMode)
                  }
                  className="field"
                >
                  <option value="keep">Conserver le fond</option>
                  <option value="auto">Retirer automatiquement</option>
                  <option value="custom">Retirer une couleur</option>
                </select>
                {options.backgroundMode === "custom" ? (
                  <input
                    type="color"
                    aria-label="Couleur du fond à retirer"
                    value={options.backgroundHex}
                    onChange={(event) => updateOption("backgroundHex", event.target.value)}
                    className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-line-strong bg-card p-1"
                  />
                ) : null}
              </div>
              {options.backgroundMode !== "keep" ? (
                <label
                  htmlFor="image-import-tolerance"
                  className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-line bg-paper/60 px-3 py-2"
                >
                  <span className="field-label">
                    Tolérance <span className="normal-case tracking-normal text-ink-faint">Lab</span>
                  </span>
                  <input
                    id="image-import-tolerance"
                    type="number"
                    min={0}
                    max={50}
                    value={options.backgroundTolerance}
                    onChange={(event) => updateOption("backgroundTolerance", event.target.value)}
                    className="field w-20 px-2 py-1 text-center text-sm"
                  />
                </label>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-soft">
                <input
                  type="checkbox"
                  checked={options.trim}
                  onChange={(event) => updateOption("trim", event.target.checked)}
                  className="h-3.5 w-3.5 accent-[#cf3a2b]"
                />
                Recadrer les marges vides
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-soft">
                <input
                  type="checkbox"
                  checked={options.dithering}
                  onChange={(event) => updateOption("dithering", event.target.checked)}
                  className="h-3.5 w-3.5 accent-[#cf3a2b]"
                />
                Tramage (Floyd–Steinberg)
              </label>
            </div>

            {issue ? (
              <p
                role="alert"
                className="rounded-lg border border-accent/40 bg-accent/5 px-3 py-2 text-xs leading-relaxed text-accent-deep"
              >
                {issue}
              </p>
            ) : null}
          </div>

          <div className="panel flex min-h-[18rem] flex-col p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="eyebrow">Aperçu</h3>
              {result ? (
                <span className="font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-soft">
                  {result.grid.size} · {result.beads} perles · {result.colors}{" "}
                  {result.colors > 1 ? "teintes" : "teinte"}
                </span>
              ) : null}
            </div>

            <div className="dot-paper relative mt-3 flex min-h-[12rem] flex-1 items-center justify-center overflow-hidden rounded-lg border border-line p-3">
              {converting ? (
                <div className="flex flex-col items-center gap-2 text-center font-mono text-[0.64rem] uppercase tracking-[0.08em] text-ink-soft">
                  <Loader2 aria-hidden className="h-5 w-5 animate-spin" />
                  Conversion en cours…
                </div>
              ) : result ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={result.preview.dataUrl}
                    alt={`Aperçu de la grille convertie ${result.grid.size}`}
                    className={`h-auto max-h-[18rem] w-auto max-w-full rounded-md [image-rendering:pixelated] ${
                      resultStale ? "opacity-35" : ""
                    }`}
                  />
                  {resultStale ? (
                    <p className="absolute inset-x-3 bottom-3 rounded-md border border-line bg-card/95 px-3 py-2 text-center font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-soft shadow-sm">
                      Réglages modifiés · actualisez l&apos;aperçu
                    </p>
                  ) : null}
                </>
              ) : sourceUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={sourceUrl}
                  alt="Image source sélectionnée"
                  className="max-h-[18rem] w-auto max-w-full rounded-md object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 text-center text-ink-faint">
                  <ImageUp aria-hidden className="h-6 w-6" />
                  <p className="text-xs leading-relaxed">
                    Choisissez une image : la conversion se lance automatiquement avec les
                    réglages ci-contre.
                  </p>
                </div>
              )}
            </div>

            {error ? (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-accent/40 bg-accent/5 px-3 py-2 text-xs leading-relaxed text-accent-deep"
              >
                {error}
              </p>
            ) : null}

            {result && !converting ? (
              <>
                {result.notes.length > 0 ? (
                  <ul className="mt-3 space-y-1 text-xs leading-relaxed text-ink-soft">
                    {result.notes.map((note, index) => (
                      <li key={index} className="flex gap-2">
                        <span aria-hidden className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {result.palette.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {result.palette.slice(0, MAX_PALETTE_PREVIEW).map((bead) => (
                      <span
                        key={bead.code}
                        title={`${bead.name} · ${bead.hex} · ×${bead.count}`}
                        className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-paper py-0.5 pl-0.5 pr-2 font-mono text-[0.58rem] text-ink-soft ${
                          resultStale ? "opacity-60" : ""
                        }`}
                      >
                        <span
                          aria-hidden
                          className="flex h-4 w-5 items-center justify-center rounded-full text-[0.5rem] font-semibold"
                          style={{ backgroundColor: bead.hex, color: contrastText(bead.hex) }}
                        >
                          {bead.code}
                        </span>
                        ×{bead.count}
                      </span>
                    ))}
                    {result.palette.length > MAX_PALETTE_PREVIEW ? (
                      <span className="self-center font-mono text-[0.58rem] text-ink-faint">
                        +{result.palette.length - MAX_PALETTE_PREVIEW}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/50 px-5 py-4 sm:px-6">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-ink-soft">
            {hasExistingArtwork
              ? "La grille actuelle sera remplacée (annulable avec Annuler)."
              : "La grille convertie s'ouvrira dans l'éditeur, prête à être retouchée."}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={handleClose} className="btn btn-ghost btn-sm">
              Annuler
            </button>
            {result && !resultStale ? (
              <button type="button" onClick={handleApply} className="btn btn-accent btn-sm">
                {hasExistingArtwork ? "Remplacer la grille" : "Importer dans la grille"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (file) void runConversion(file, options);
                }}
                disabled={!canConvert}
                className="btn btn-ink btn-sm"
              >
                {converting ? (
                  <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
                ) : resultStale ? (
                  <RefreshCw aria-hidden className="h-3.5 w-3.5" />
                ) : (
                  <ImageUp aria-hidden className="h-3.5 w-3.5" />
                )}
                {convertLabel}
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
