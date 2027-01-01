import { deleteCommentsForPattern } from "./comments";
import { PatternNotFoundError } from "./errors";
import { createPattern, deletePattern, getPatternBySlug, updatePattern } from "./repository";
import type { Pattern } from "./types";
import { parseCreateInput, parseUpdateInput } from "./validation";

/**
 * Cas d'usage partagés par l'API REST et le serveur MCP :
 * valider la charge utile, puis lire ou modifier la base.
 */

export interface PatternMutationResult {
  pattern: Pattern;
  /** Avertissements non bloquants (ex. conversion d'un hexadécimal). */
  notes: string[];
}

export async function createPatternFromPayload(payload: unknown): Promise<PatternMutationResult> {
  const input = parseCreateInput(payload);
  const pattern = await createPattern({
    name: input.name,
    description: input.description,
    tags: input.tags,
    cells: input.cells,
    slug: input.slug,
  });
  return { pattern, notes: input.notes };
}

export async function updatePatternFromPayload(slug: string, payload: unknown): Promise<PatternMutationResult> {
  const input = parseUpdateInput(payload);
  const pattern = await updatePattern(slug, {
    name: input.name,
    description: input.description,
    tags: input.tags,
    cells: input.cells,
  });
  if (!pattern) throw new PatternNotFoundError(slug);
  return { pattern, notes: input.notes };
}

export async function deletePatternBySlug(slug: string): Promise<Pattern> {
  const pattern = await getPatternBySlug(slug);
  if (!pattern) throw new PatternNotFoundError(slug);
  const removed = await deletePattern(slug);
  if (!removed) throw new PatternNotFoundError(slug);
  await deleteCommentsForPattern(slug);
  return pattern;
}
