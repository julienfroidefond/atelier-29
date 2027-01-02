"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Check,
  Eraser,
  ExternalLink,
  ImageUp,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { ImageImportDialog, type ImportedGridSummary } from "@/components/ImageImportDialog";
import { resolveEditorShortcut, type EditorTool } from "@/lib/editor-shortcuts";
import { analyzeCells, cloneCells, createEmptyCells, getGridDimensions, resizeCells } from "@/lib/grid";
import { BEAD_PALETTE, contrastText, getBeadColor } from "@/lib/palette";
import { MAX_GRID_HEIGHT, MAX_GRID_WIDTH, type Cells, type Pattern } from "@/lib/types";

interface EditorProps {
  initialPattern?: Pattern | null;
}

const TOOLS: { id: EditorTool; label: string; icon: typeof Pencil; hint: string; key: string }[] = [
  { id: "pencil", label: "Crayon", icon: Pencil, hint: "Poser la perle sélectionnée", key: "B" },
  { id: "eraser", label: "Gomme", icon: Eraser, hint: "Vider les cases", key: "E" },
  { id: "bucket", label: "Pot", icon: PaintBucket, hint: "Remplir une zone de même couleur", key: "G" },
  { id: "picker", label: "Pipette", icon: Pipette, hint: "Reprendre la couleur d'une case", key: "I" },
];

const MAX_HISTORY = 60;

interface StrokeState {
  snapshot: Cells;
  dirty: boolean;
  lastKey: string | null;
}

function floodFill(cells: Cells, startX: number, startY: number, replacement: string): Cells | null {
  const target = cells[startY]?.[startX] ?? null;
  if (target === replacement) return null;

  const next = cloneCells(cells);
  const width = cells[0]?.length ?? 0;
  const height = cells.length;
  const stack: [number, number][] = [[startX, startY]];
  const seen = new Set<string>();

  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    if (x < 0 || x >= width || y < 0 || y >= height) continue;
    const key = `${x}-${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if ((next[y][x] ?? null) !== target) continue;
    next[y][x] = replacement;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return next;
}

export function Editor({ initialPattern = null }: EditorProps) {
  const router = useRouter();
  const editing = Boolean(initialPattern);

  const [name, setName] = useState(initialPattern?.name ?? "");
  const [description, setDescription] = useState(initialPattern?.description ?? "");
  const [tagsInput, setTagsInput] = useState(initialPattern ? initialPattern.tags.join(", ") : "");
  const [slug, setSlug] = useState<string | null>(initialPattern?.slug ?? null);

  const initialCells = useMemo(
    () => (initialPattern ? cloneCells(initialPattern.cells) : createEmptyCells()),
    [initialPattern],
  );
  const [cells, setCells] = useState<Cells>(initialCells);
  const cellsRef = useRef<Cells>(initialCells);
  const { width, height } = useMemo(() => getGridDimensions(cells), [cells]);
  const [gridWidthInput, setGridWidthInput] = useState(String(getGridDimensions(initialCells).width));
  const [gridHeightInput, setGridHeightInput] = useState(String(getGridDimensions(initialCells).height));
  const [past, setPast] = useState<Cells[]>([]);
  const [future, setFuture] = useState<Cells[]>([]);

  const [tool, setTool] = useState<EditorTool>("pencil");
  const [selectedCode, setSelectedCode] = useState("10");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const strokeRef = useRef<StrokeState | null>(null);

  const analysis = useMemo(() => analyzeCells(cells), [cells]);
  const selectedColor = getBeadColor(selectedCode) ?? BEAD_PALETTE[0];

  useEffect(() => {
    if (!savedMessage) return;
    const timer = window.setTimeout(() => setSavedMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [savedMessage]);

  const updateCells = (next: Cells) => {
    cellsRef.current = next;
    setCells(next);
  };

  const syncSizeInputs = (next: Cells) => {
    const dims = getGridDimensions(next);
    setGridWidthInput(String(dims.width));
    setGridHeightInput(String(dims.height));
  };

  const pushHistory = (snapshot: Cells) => {
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneCells(snapshot)]);
    setFuture([]);
  };

  const cellFromPointer = (event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const element = gridRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * height);
    if (x < 0 || x >= width || y < 0 || y >= height) return null;
    return { x, y };
  };

  const applyAt = (x: number, y: number, isStart: boolean) => {
    if (tool === "picker") {
      const picked = cellsRef.current[y]?.[x] ?? null;
      if (picked) {
        setSelectedCode(picked);
        setTool("pencil");
      }
      return;
    }

    if (tool === "bucket") {
      if (!isStart) return;
      const next = floodFill(cellsRef.current, x, y, selectedCode);
      if (next) {
        pushHistory(cellsRef.current);
        updateCells(next);
      }
      return;
    }

    const stroke = strokeRef.current;
    if (!stroke) return;
    const key = `${x}-${y}`;
    if (stroke.lastKey === key) return;
    stroke.lastKey = key;

    const value = tool === "eraser" ? null : selectedCode;
    if ((cellsRef.current[y]?.[x] ?? null) === value) return;

    const next = cloneCells(cellsRef.current);
    next[y][x] = value;
    updateCells(next);
    stroke.dirty = true;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const cell = cellFromPointer(event);
    if (!cell) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setError(null);
    setSavedMessage(null);

    if (tool === "pencil" || tool === "eraser") {
      strokeRef.current = { snapshot: cloneCells(cellsRef.current), dirty: false, lastKey: null };
    } else {
      strokeRef.current = null;
    }
    applyAt(cell.x, cell.y, true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!strokeRef.current) return;
    const cell = cellFromPointer(event);
    if (!cell) return;
    applyAt(cell.x, cell.y, false);
  };

  const finishStroke = () => {
    const stroke = strokeRef.current;
    strokeRef.current = null;
    if (!stroke || !stroke.dirty) return;
    pushHistory(stroke.snapshot);
  };

  const undo = () => {
    finishStroke();
    if (past.length === 0) return;
    const snapshot = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture([cloneCells(cellsRef.current), ...future].slice(0, MAX_HISTORY));
    updateCells(snapshot);
    syncSizeInputs(snapshot);
    setSavedMessage(null);
  };

  const redo = () => {
    finishStroke();
    if (future.length === 0) return;
    const snapshot = future[0];
    setFuture(future.slice(1));
    setPast([...past.slice(-(MAX_HISTORY - 1)), cloneCells(cellsRef.current)]);
    updateCells(snapshot);
    syncSizeInputs(snapshot);
    setSavedMessage(null);
  };

  const shortcutsRef = useRef({ importOpen, undo, redo });
  useEffect(() => {
    shortcutsRef.current = { importOpen, undo, redo };
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const { importOpen, undo, redo } = shortcutsRef.current;
      if (importOpen) return;
      const shortcut = resolveEditorShortcut(event);
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut.type === "undo") undo();
      else if (shortcut.type === "redo") redo();
      else if (shortcut.type === "save") {
        if (!event.repeat) formRef.current?.requestSubmit();
      } else setTool(shortcut.tool);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const clearGrid = () => {
    if (analysis.beads === 0) return;
    if (!window.confirm("Vider entièrement la grille ? Cette action peut être annulée avec le bouton Annuler.")) return;
    pushHistory(cellsRef.current);
    updateCells(createEmptyCells(width, height));
    setSavedMessage(null);
  };

  const applyResize = () => {
    const nextWidth = Math.min(MAX_GRID_WIDTH, Math.max(1, Math.trunc(Number(gridWidthInput)) || 1));
    const nextHeight = Math.min(MAX_GRID_HEIGHT, Math.max(1, Math.trunc(Number(gridHeightInput)) || 1));
    setGridWidthInput(String(nextWidth));
    setGridHeightInput(String(nextHeight));
    if (nextWidth === width && nextHeight === height) return;
    pushHistory(cellsRef.current);
    updateCells(resizeCells(cellsRef.current, nextWidth, nextHeight));
    setSavedMessage(null);
  };

  const handleImport = (imported: Cells, summary: ImportedGridSummary) => {
    finishStroke();
    pushHistory(cellsRef.current);
    updateCells(imported);
    syncSizeInputs(imported);
    setError(null);
    setIssues([]);
    setSavedMessage(
      `Image convertie et chargée : ${summary.width} × ${summary.height}, ${summary.beads} perles, ${summary.colors} ${summary.colors > 1 ? "teintes" : "teinte"}.`,
    );
  };

  const chooseColor = (code: string) => {
    setSelectedCode(code);
    if (tool === "eraser" || tool === "picker") setTool("pencil");
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    finishStroke();

    setSaving(true);
    setError(null);
    setIssues([]);
    setSavedMessage(null);

    const tags = tagsInput
      .split(/[,\n]/)
      .map((tag) => tag.replace(/^#+/, "").trim())
      .filter(Boolean);

    const payload = {
      name: name.trim(),
      description: description.trim(),
      tags,
      cells: cellsRef.current,
    };

    try {
      const endpoint = editing && slug ? `/api/patterns/${encodeURIComponent(slug)}` : "/api/patterns";
      const response = await fetch(endpoint, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            pattern?: Pattern;
            error?: string;
            issues?: string[];
          }
        | null;

      if (!response.ok || !data?.pattern) {
        setError(data?.error ?? "L'enregistrement a échoué. Vérifiez la connexion au serveur et réessayez.");
        setIssues(Array.isArray(data?.issues) ? data.issues : []);
        return;
      }

      if (editing && slug) {
        setCells(data.pattern.cells);
        cellsRef.current = data.pattern.cells;
        setName(data.pattern.name);
        setDescription(data.pattern.description);
        setTagsInput(data.pattern.tags.join(", "));
        const savedDims = getGridDimensions(data.pattern.cells);
        setGridWidthInput(String(savedDims.width));
        setGridHeightInput(String(savedDims.height));
        setPast([]);
        setFuture([]);
        setSavedMessage("Modifications enregistrées. La fiche publique est à jour.");
        router.refresh();
      } else {
        setSlug(data.pattern.slug);
        router.push(`/modeles/${data.pattern.slug}`);
        router.refresh();
      }
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!slug || deleting) return;
    if (!window.confirm(`Supprimer définitivement le modèle « ${name || slug} » ?`)) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/patterns/${encodeURIComponent(slug)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "La suppression a échoué.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Impossible de joindre le serveur pour supprimer le modèle.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={handleSave} noValidate>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* ---------------------------------------------------------------- */}
        {/*  Plan de travail                                                  */}
        {/* ---------------------------------------------------------------- */}
        <div>
          <div className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Outils de dessin">
                {TOOLS.map((item) => {
                  const Icon = item.icon;
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={`${item.hint} (${item.key})`}
                      aria-keyshortcuts={item.key}
                      aria-pressed={active}
                      onClick={() => setTool(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 font-mono text-[0.66rem] uppercase tracking-[0.06em] transition-colors ${
                        active
                          ? "border-ink bg-ink text-card"
                          : "border-line bg-card text-ink-soft hover:border-line-strong hover:text-ink"
                      }`}
                    >
                      <Icon aria-hidden className="h-3.5 w-3.5" /> {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={undo}
                  disabled={past.length === 0}
                  title="Annuler (Ctrl+Z)"
                  aria-label="Annuler (Ctrl+Z)"
                  aria-keyshortcuts="Control+Z Meta+Z"
                  className="btn btn-ghost btn-icon btn-sm"
                >
                  <Undo2 aria-hidden className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={redo}
                  disabled={future.length === 0}
                  title="Rétablir (Ctrl+Y ou Ctrl+Maj+Z)"
                  aria-label="Rétablir (Ctrl+Y ou Ctrl+Maj+Z)"
                  aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
                  className="btn btn-ghost btn-icon btn-sm"
                >
                  <Redo2 aria-hidden className="h-4 w-4" />
                </button>
                <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  title="Importer une image et la convertir en grille de perles"
                  className="btn btn-outline btn-sm"
                >
                  <ImageUp aria-hidden className="h-3.5 w-3.5" /> Importer une image
                </button>
                <button
                  type="button"
                  onClick={clearGrid}
                  disabled={analysis.beads === 0}
                  title="Vider la grille"
                  className="btn btn-ghost btn-sm"
                >
                  <Trash2 aria-hidden className="h-3.5 w-3.5" /> Vider
                </button>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-line bg-paper/70 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-ink/15 font-mono text-[0.64rem] font-semibold"
                  style={{ backgroundColor: selectedColor.hex, color: contrastText(selectedColor.hex) }}
                >
                  {selectedColor.code}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm leading-tight text-ink">{selectedColor.name}</p>
                  <p className="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-ink-faint">
                    Perle {selectedColor.code} · {selectedColor.hex}
                  </p>
                </div>
              </div>
              <p className="hidden shrink-0 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-soft sm:block">
                {TOOLS.find((item) => item.id === tool)?.hint}
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2 rounded-lg border border-line bg-paper/70 px-3 py-2">
              <span className="field-label self-center">Grille</span>
              <label className="flex items-center gap-1.5 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-soft">
                Colonnes
                <input
                  type="number"
                  min={1}
                  max={MAX_GRID_WIDTH}
                  value={gridWidthInput}
                  onChange={(event) => setGridWidthInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyResize();
                    }
                  }}
                  className="field w-16 px-2 py-1 text-center text-sm"
                />
              </label>
              <span aria-hidden className="pb-1.5 font-mono text-xs text-ink-faint">×</span>
              <label className="flex items-center gap-1.5 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-ink-soft">
                Lignes
                <input
                  type="number"
                  min={1}
                  max={MAX_GRID_HEIGHT}
                  value={gridHeightInput}
                  onChange={(event) => setGridHeightInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyResize();
                    }
                  }}
                  className="field w-16 px-2 py-1 text-center text-sm"
                />
              </label>
              <button type="button" onClick={applyResize} className="btn btn-outline btn-sm ml-auto">
                Redimensionner
              </button>
            </div>

            <div
              ref={gridRef}
              role="img"
              aria-label={`Grille de dessin ${width} par ${height}. ${analysis.beads} perles posées. Utilisez la palette et les outils pour dessiner.`}
              className={`editor-grid mt-4 grid w-full overflow-hidden rounded-lg border border-line-strong bg-card select-none ${
                tool === "picker" ? "cursor-copy" : ""
              }`}
              style={{
                // Colonnes et lignes explicites en 1fr : les cases remplissent
                // exactement la grille, sans fine ligne claire entre deux rangées.
                gridTemplateColumns: `repeat(${Math.max(1, width)}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${Math.max(1, height)}, minmax(0, 1fr))`,
                aspectRatio: `${Math.max(1, width)} / ${Math.max(1, height)}`,
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              onLostPointerCapture={finishStroke}
              onContextMenu={(event) => event.preventDefault()}
            >
              {cells.flatMap((row, y) =>
                row.map((code, x) => {
                  const color = code ? getBeadColor(code) : undefined;
                  return (
                    <div
                      key={`${x}-${y}`}
                      className={`min-h-0 min-w-0${color ? "" : " editor-cell-empty"}`}
                      style={{
                        backgroundColor: color?.hex,
                        boxShadow: "inset -0.5px -0.5px 0 rgba(183, 169, 143, 0.5)",
                      }}
                    />
                  );
                }),
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.64rem] uppercase tracking-[0.08em] text-ink-soft">
              <span>
                {width} × {height} · {analysis.beads} perles · {analysis.colors} {analysis.colors > 1 ? "teintes" : "teinte"}
              </span>
              <span className="text-ink-faint">Cliquez ou glissez pour dessiner · Ctrl+Z annuler · Ctrl+Y rétablir</span>
            </div>
          </div>

          {analysis.usage.length > 0 ? (
            <div className="panel mt-5 p-5">
              <h2 className="eyebrow">Teintes utilisées</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {analysis.usage.map((bead) => (
                  <li
                    key={bead.code}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-paper py-1 pl-1 pr-3 text-xs"
                    title={bead.hex}
                  >
                    <span
                      className="flex h-6 w-8 items-center justify-center rounded-full font-mono text-[0.6rem] font-semibold"
                      style={{ backgroundColor: bead.hex, color: contrastText(bead.hex) }}
                    >
                      {bead.code}
                    </span>
                    <span>{bead.name}</span>
                    <span className="font-mono text-[0.62rem] text-ink-faint">×{bead.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/*  Palette et fiche                                                 */}
        {/* ---------------------------------------------------------------- */}
        <aside className="space-y-5">
          <section className="panel p-5" aria-label="Palette de 40 teintes">
            <div className="flex items-center justify-between">
              <h2 className="eyebrow">Palette</h2>
              <span className="font-mono text-[0.62rem] text-ink-faint">40 teintes</span>
            </div>
            <div className="mt-4 grid grid-cols-8 gap-1.5">
              {BEAD_PALETTE.map((bead) => {
                const active = bead.code === selectedCode;
                return (
                  <button
                    key={bead.code}
                    type="button"
                    onClick={() => chooseColor(bead.code)}
                    aria-pressed={active}
                    aria-label={`Perle ${bead.code} — ${bead.name}`}
                    title={`${bead.code} · ${bead.name} · ${bead.hex}`}
                    className={`flex aspect-square items-center justify-center rounded-md border font-mono text-[0.6rem] font-semibold leading-none transition-transform hover:scale-105 ${
                      active
                        ? "z-10 scale-110 border-ink ring-2 ring-ink ring-offset-2 ring-offset-card"
                        : "border-ink/15"
                    }`}
                    style={{ backgroundColor: bead.hex, color: contrastText(bead.hex) }}
                  >
                    {bead.code}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="panel p-5" aria-label="Fiche du modèle">
            <h2 className="eyebrow">Fiche du modèle</h2>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="pattern-name" className="field-label">
                  Nom <span className="text-accent">*</span>
                </label>
                <input
                  id="pattern-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  required
                  placeholder="Ex. Renard curieux"
                  className="field mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="pattern-description" className="field-label">
                  Description
                </label>
                <textarea
                  id="pattern-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={600}
                  rows={4}
                  placeholder="Quelques mots sur le modèle, ses couleurs, son inspiration…"
                  className="field mt-1.5 resize-y"
                />
                <p className="mt-1 text-right font-mono text-[0.6rem] text-ink-faint">{description.length}/600</p>
              </div>

              <div>
                <label htmlFor="pattern-tags" className="field-label">
                  Tags
                </label>
                <input
                  id="pattern-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(event) => setTagsInput(event.target.value)}
                  placeholder="nature, classique, animaux"
                  className="field mt-1.5"
                />
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                  Séparez les tags par des virgules (8 maximum).
                </p>
              </div>

              <div className="rounded-lg border border-line bg-paper/70 px-3 py-2.5 font-mono text-[0.64rem] leading-relaxed text-ink-soft">
                {slug ? (
                  <span>
                    Adresse publique :{" "}
                    <Link
                      href={`/modeles/${slug}`}
                      className="inline-flex items-center gap-1 font-medium text-ink underline decoration-accent underline-offset-2 hover:text-accent"
                    >
                      /modeles/{slug} <ExternalLink aria-hidden className="h-3 w-3" />
                    </Link>
                  </span>
                ) : (
                  <span>L&apos;adresse publique sera dérivée du nom du modèle.</span>
                )}
              </div>
            </div>

            {error ? (
              <div role="alert" className="mt-5 rounded-lg border border-accent/40 bg-accent/5 px-3.5 py-3 text-sm text-accent-deep">
                <p className="font-medium">{error}</p>
                {issues.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed">
                    {issues.map((issue, index) => (
                      <li key={index}>{issue}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {savedMessage ? (
              <p
                role="status"
                className="mt-5 flex items-start gap-2 rounded-lg border border-green/30 bg-green/5 px-3.5 py-3 text-sm text-green"
              >
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {savedMessage}
              </p>
            ) : null}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={saving}
                title="Enregistrer (Ctrl+S)"
                aria-keyshortcuts="Control+S Meta+S"
                className="btn btn-accent w-full"
              >
                <Save aria-hidden className="h-3.5 w-3.5" />
                {saving
                  ? "Enregistrement…"
                  : editing
                    ? "Enregistrer les modifications"
                    : "Publier le modèle"}
              </button>
              {editing && slug ? (
                <div className="flex gap-2">
                  <Link href={`/modeles/${slug}`} className="btn btn-outline btn-sm flex-1">
                    Voir la fiche
                  </Link>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="btn btn-danger btn-sm flex-1"
                  >
                    <Trash2 aria-hidden className="h-3.5 w-3.5" />
                    {deleting ? "Suppression…" : "Supprimer"}
                  </button>
                </div>
              ) : null}
            </div>

            <p className="mt-4 text-xs leading-relaxed text-ink-soft">
              {editing
                ? "Le slug du modèle ne change pas lors d'une modification."
                : "Une fois publié, le modèle rejoint la galerie et la grille est prête à être imprimée."}
            </p>
          </section>
        </aside>
      </div>

      <ImageImportDialog
        open={importOpen}
        hasExistingArtwork={analysis.beads > 0}
        onClose={() => setImportOpen(false)}
        onApply={handleImport}
      />
    </form>
  );
}
