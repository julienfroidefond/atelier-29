import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { AppError } from "./errors";
import { analyzeCells, cellsToSymbolRows } from "./grid";
import { BEAD_PALETTE } from "./palette";
import {
  createPatternFromPayload,
  deletePatternBySlug,
  updatePatternFromPayload,
} from "./pattern-service";
import { getPatternBySlug, listPatterns, summarizePattern } from "./repository";
import type { Pattern } from "./types";
import { createPatternShape, updatePatternShape } from "./validation";

export const MCP_SERVER_NAME = "atelier-29";
export const MCP_SERVER_VERSION = "1.1.0";

const MCP_INSTRUCTIONS = `Atelier 29 gère une galerie de modèles de perles à repasser en pixel art. Les grilles sont de dimensions libres : 29 × 29 par défaut, mais toute taille rectangulaire jusqu'à 256 × 256 (65 536 cellules) est acceptée, y compris plus grande que 29 × 29.
Chaque modèle est composé de perles prises dans une palette de 40 teintes numérotées de 01 à 40 (outil list_palette).

Pour créer un modèle :
1. Composez une grille de symboles : une ligne par rangée, toutes de même longueur, avec "." pour une case vide et un symbole par couleur (par exemple "R" pour le rouge). Exemple 29 × 29 : 29 lignes de 29 caractères ; pour un modèle plus grand, autant de lignes et de colonnes que nécessaire (dans les limites ci-dessus).
2. Associez chaque symbole à une couleur dans legend : un code de perle ("10") ou un code hexadécimal ("#D63A2E") qui sera rapproché de la perle la plus proche.
3. Appelez create_pattern avec name, rows, legend, et éventuellement description, tags et slug.
Vous pouvez aussi fournir directement cells : matrice rectangulaire de codes de perles (ou null), par exemple 34 lignes de 42 cellules.
4. Relisez le résultat avec get_pattern (qui renvoie la grille en symboles, sa légende et ses dimensions) et vérifiez que le dessin correspond à l'intention.

Conseils de composition : travaillez par grandes masses, limitez-vous à 6 à 12 teintes, utilisez des contours foncés (perle 24) et vérifiez les symétries. Un modèle réussi reste lisible à petite taille.
Les outils update_pattern et delete_pattern permettent de faire évoluer ou de retirer un modèle existant.`;

/* -------------------------------------------------------------------------- */
/*  Formatage des réponses                                                    */
/* -------------------------------------------------------------------------- */

function formatPattern(pattern: Pattern) {
  const analysis = analyzeCells(pattern.cells);
  const { rows, legend } = cellsToSymbolRows(pattern.cells);
  return {
    slug: pattern.slug,
    name: pattern.name,
    description: pattern.description,
    tags: pattern.tags,
    url: `/modeles/${pattern.slug}`,
    width: pattern.width,
    height: pattern.height,
    size: `${pattern.width}x${pattern.height}`,
    beads: analysis.beads,
    colors: analysis.colors,
    palette: analysis.usage,
    rows,
    legend,
    createdAt: pattern.createdAt,
    updatedAt: pattern.updatedAt,
  };
}

function jsonResult(payload: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

function errorResult(error: unknown): CallToolResult {
  if (error instanceof AppError) {
    const details = error.issues.length > 0 ? `\n${error.issues.map((issue) => `- ${issue}`).join("\n")}` : "";
    return { isError: true, content: [{ type: "text", text: `${error.message}${details}` }] };
  }
  console.error("[atelier-29:mcp]", error);
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: "Une erreur interne est survenue pendant l'opération. Vérifiez la connexion à la base et réessayez.",
      },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/*  Serveur MCP                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Construit un serveur MCP neuf avec les six outils de l'atelier.
 * Le transport (HTTP Streamable ou stdio) est branché par l'appelant.
 */
export function createAtelierMcpServer(): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION, title: "Atelier 29" },
    { instructions: MCP_INSTRUCTIONS },
  );

  server.registerTool(
    "list_palette",
    {
      title: "Palette de l'atelier",
      description:
        "Liste les 40 teintes de perles disponibles : code à deux chiffres (01 à 40), nom français et code hexadécimal. À consulter avant de composer une grille.",
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const lines = BEAD_PALETTE.map((bead) => `${bead.code}  ${bead.name.padEnd(16, " ")} ${bead.hex}`);
      return {
        content: [
          {
            type: "text",
            text: `Palette Atelier 29 — 40 teintes\nCode de perle utilisé dans les grilles, nom, code hexadécimal :\n\n${lines.join("\n")}`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_patterns",
    {
      title: "Lister les modèles",
      description:
        "Liste les modèles de la galerie (slug, nom, description, tags, nombre de perles et de couleurs). Filtres facultatifs : tag et recherche textuelle q.",
      inputSchema: {
        tag: z.string().optional().describe("Ne garder que les modèles portant ce tag (sans #)."),
        q: z.string().optional().describe("Recherche libre dans le nom, la description et les tags."),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ tag, q }) => {
      try {
        const patterns = await listPatterns({ tag, q });
        return jsonResult({
          total: patterns.length,
          patterns: patterns.map((pattern) => ({
            slug: pattern.slug,
            name: pattern.name,
            description: pattern.description,
            tags: pattern.tags,
            width: pattern.width,
            height: pattern.height,
            size: `${pattern.width}x${pattern.height}`,
            beads: pattern.beads,
            colors: pattern.colors,
            url: `/modeles/${pattern.slug}`,
            updatedAt: pattern.updatedAt,
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "get_pattern",
    {
      title: "Lire un modèle",
      description:
        "Renvoie un modèle complet : fiche, statistiques et dimensions, et grille ré-exportée sous forme de lignes de symboles (rows, une ligne par rangée) avec sa légende (legend, symbole → code de perle).",
      inputSchema: {
        slug: z.string().trim().min(1).describe("Slug du modèle, tel qu'il apparaît dans /modeles/<slug>."),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }) => {
      try {
        const pattern = await getPatternBySlug(slug);
        if (!pattern) {
          return {
            isError: true,
            content: [{ type: "text", text: `Aucun modèle ne correspond au slug « ${slug} ». Utilisez list_patterns pour voir les slugs disponibles.` }],
          };
        }
        return jsonResult(formatPattern(pattern));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "create_pattern",
    {
      title: "Créer un modèle",
      description:
        "Ajoute un modèle à la galerie. Fournissez soit une grille textuelle (rows : une ligne de symboles par rangée, toutes de même longueur, avec « . » pour le vide, et legend : symbole → code de perle 01–40 ou hexadécimal), soit cells (matrice rectangulaire de codes de perle ou null). Les grilles vont de 1 × 1 à 256 × 256 cellules : 29 × 29 est la taille par défaut, mais les modèles peuvent être plus grands. Le slug est dérivé du nom s'il est omis. Renvoie le modèle créé et son URL.",
      inputSchema: createPatternShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const { pattern, notes } = await createPatternFromPayload(args);
        const summary = summarizePattern(pattern);
        return jsonResult({
          message: `Modèle « ${pattern.name} » créé. Fiche : /modeles/${pattern.slug}`,
          notes,
          pattern: formatPattern(pattern),
          summary,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "update_pattern",
    {
      title: "Modifier un modèle",
      description:
        "Met à jour un modèle existant désigné par son slug. Tous les champs sont facultatifs : name, description, tags, et/ou une nouvelle grille (rows + legend, ou cells) de dimensions libres. Le slug ne change pas. Renvoie le modèle mis à jour.",
      inputSchema: updatePatternShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ slug, ...changes }) => {
      try {
        const { pattern, notes } = await updatePatternFromPayload(slug, changes);
        return jsonResult({
          message: `Modèle « ${pattern.name} » mis à jour. Fiche : /modeles/${pattern.slug}`,
          notes,
          pattern: formatPattern(pattern),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "delete_pattern",
    {
      title: "Supprimer un modèle",
      description: "Supprime définitivement un modèle de la galerie, désigné par son slug. À utiliser avec discernement.",
      inputSchema: {
        slug: z.string().trim().min(1).describe("Slug du modèle à supprimer."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }) => {
      try {
        const pattern = await deletePatternBySlug(slug);
        return jsonResult({
          message: `Modèle « ${pattern.name} » (${pattern.slug}) supprimé.`,
          deleted: { slug: pattern.slug, name: pattern.name },
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
