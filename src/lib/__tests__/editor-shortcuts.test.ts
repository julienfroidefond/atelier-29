import { describe, expect, it } from "vitest";
import { resolveEditorShortcut, type ShortcutEvent } from "../editor-shortcuts";

function keyEvent(key: string, overrides: Partial<ShortcutEvent> = {}): ShortcutEvent {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    target: null,
    ...overrides,
  };
}

describe("raccourcis clavier de l'éditeur", () => {
  it("annule avec Ctrl+Z et Cmd+Z, rétablit avec Ctrl+Y, Cmd+Shift+Z et Ctrl+Shift+Z", () => {
    expect(resolveEditorShortcut(keyEvent("z", { ctrlKey: true }))).toEqual({ type: "undo" });
    expect(resolveEditorShortcut(keyEvent("z", { metaKey: true }))).toEqual({ type: "undo" });
    expect(resolveEditorShortcut(keyEvent("y", { ctrlKey: true }))).toEqual({ type: "redo" });
    expect(resolveEditorShortcut(keyEvent("y", { metaKey: true }))).toEqual({ type: "redo" });
    expect(resolveEditorShortcut(keyEvent("Z", { ctrlKey: true, shiftKey: true }))).toEqual({ type: "redo" });
    expect(resolveEditorShortcut(keyEvent("z", { metaKey: true, shiftKey: true }))).toEqual({ type: "redo" });
  });

  it("enregistre avec Ctrl+S et Cmd+S, même dans un champ de texte", () => {
    expect(resolveEditorShortcut(keyEvent("s", { ctrlKey: true }))).toEqual({ type: "save" });
    expect(resolveEditorShortcut(keyEvent("s", { metaKey: true }))).toEqual({ type: "save" });
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(resolveEditorShortcut(keyEvent("s", { ctrlKey: true, target: input }))).toEqual({ type: "save" });
  });

  it("sélectionne les outils avec B, E, G et I", () => {
    expect(resolveEditorShortcut(keyEvent("b"))).toEqual({ type: "tool", tool: "pencil" });
    expect(resolveEditorShortcut(keyEvent("e"))).toEqual({ type: "tool", tool: "eraser" });
    expect(resolveEditorShortcut(keyEvent("g"))).toEqual({ type: "tool", tool: "bucket" });
    expect(resolveEditorShortcut(keyEvent("i"))).toEqual({ type: "tool", tool: "picker" });
    expect(resolveEditorShortcut(keyEvent("B", { shiftKey: true }))).toEqual({ type: "tool", tool: "pencil" });
  });

  it("laisse les champs de saisie gérer leurs propres raccourcis", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      const target = { tagName } as unknown as EventTarget;
      expect(resolveEditorShortcut(keyEvent("z", { ctrlKey: true, target }))).toBeNull();
      expect(resolveEditorShortcut(keyEvent("z", { metaKey: true, target }))).toBeNull();
      expect(resolveEditorShortcut(keyEvent("y", { ctrlKey: true, target }))).toBeNull();
      expect(resolveEditorShortcut(keyEvent("b", { target }))).toBeNull();
    }
    const editable = { tagName: "DIV", isContentEditable: true } as unknown as EventTarget;
    expect(resolveEditorShortcut(keyEvent("e", { target: editable }))).toBeNull();
  });

  it("ignore les combinaisons non prises en charge", () => {
    expect(resolveEditorShortcut(keyEvent("z", { ctrlKey: true, altKey: true }))).toBeNull();
    expect(resolveEditorShortcut(keyEvent("b", { ctrlKey: true }))).toBeNull();
    expect(resolveEditorShortcut(keyEvent("x"))).toBeNull();
    expect(resolveEditorShortcut(keyEvent("s", { ctrlKey: true, altKey: true }))).toBeNull();
  });
});
