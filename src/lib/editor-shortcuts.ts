export type EditorTool = "pencil" | "eraser" | "bucket" | "picker";

export type EditorShortcut =
  | { type: "undo" }
  | { type: "redo" }
  | { type: "save" }
  | { type: "tool"; tool: EditorTool };

type ShortcutTarget = {
  tagName?: string;
  isContentEditable?: boolean;
};

export interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}

const TOOL_KEYS: Record<string, EditorTool> = {
  b: "pencil",
  e: "eraser",
  g: "bucket",
  i: "picker",
};

/** Vrai si le focus est dans un champ de saisie ou un contenu éditable. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as ShortcutTarget;
  if (element.isContentEditable) return true;
  const tag = element.tagName?.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

/**
 * Traduit un appui clavier de l'éditeur en action :
 * - Ctrl/Cmd+Z : annuler ; Ctrl/Cmd+Y ou Ctrl/Cmd+Maj+Z : rétablir
 * - Ctrl/Cmd+S : enregistrer
 * - B, E, G, I : crayon, gomme, pot, pipette
 *
 * Dans un champ de texte, seuls Ctrl/Cmd+S est intercepté : les autres
 * raccourcis restent au champ (annulation de frappe, lettres saisies).
 */
export function resolveEditorShortcut(event: ShortcutEvent): EditorShortcut | null {
  const key = event.key.toLowerCase();
  const primary = event.ctrlKey || event.metaKey;
  const editable = isEditableTarget(event.target);

  if (primary) {
    if (event.altKey) return null;
    if (key === "s") return { type: "save" };
    if (editable) return null;
    if (key === "z") return event.shiftKey ? { type: "redo" } : { type: "undo" };
    if (key === "y") return { type: "redo" };
    return null;
  }

  if (event.altKey || editable) return null;
  const tool = TOOL_KEYS[key];
  return tool ? { type: "tool", tool } : null;
}
