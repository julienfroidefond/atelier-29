import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { AppError, PatternValidationError } from "./errors";
import {
  analyzeCells,
  cellsToSymbolRows,
  compileGrid,
  getGridDimensions,
  isEmptyCells,
  normalizeCells,
} from "./grid";
import {
  DEFAULT_BACKGROUND_TOLERANCE,
  DEFAULT_MAX_COLORS,
} from "./image-conversion";
import { convertImageToCells, DEFAULT_CONVERT_WIDTH, renderCellsPng } from "./image-pipeline";
import { BEAD_PALETTE } from "./palette";
import {
  createPatternFromPayload,
  deletePatternBySlug,
  updatePatternFromPayload,
} from "./pattern-service";
import { getPatternBySlug, listPatterns, summarizePattern } from "./repository";
import { MAX_GRID_HEIGHT, MAX_GRID_WIDTH, type Cells, type Pattern } from "./types";
import { createPatternShape, updatePatternShape } from "./validation";

export const MCP_SERVER_NAME = "atelier-29";
export const MCP_SERVER_VERSION = "1.2.0";

const MCP_INSTRUCTIONS = `Atelier 29 gère une galerie de modèles de perles à repasser en pixel art. Les grilles sont de dimensions libres : 29 × 29 par défaut, mais toute taille rectangulaire jusqu'à 256 × 256 (65 536 cellules) est acceptée, y compris plus grande que 29 × 29.
Chaque modèle est composé de perles prises dans une palette de 40 teintes numérotées de 01 à 40 (outil list_palette).

Pour créer un modèle :
1. Composez une grille de symboles : une ligne par rangée, toutes de même longueur, avec "." pour une case vide et un symbole par couleur (par exemple "R" pour le rouge). Exemple 29 × 29 : 29 lignes de 29 caractères ; pour un modèle plus grand, autant de lignes et de colonnes que nécessaire (dans les limites ci-dessus).
2. Associez chaque symbole à une couleur dans legend : un code de perle ("10") ou un code hexadécimal ("#D63A2E") qui sera rapproché de la perle la plus proche.
3. Appelez create_pattern avec name, rows, legend, et éventuellement description, tags et slug.
Vous pouvez aussi fournir directement cells : matrice rectangulaire de codes de perles (ou null), par exemple 34 lignes de 42 cellules.
4. Relisez le résultat avec get_pattern (qui renvoie la grille en symboles, sa légende et ses dimensions) et vérifiez que le dessin correspond à l'intention.

Pour partir d'une image (photo, dessin, pixel art) :
1. Appelez convert_image avec source : URL http(s) publique, data URL (data:image/...;base64,...) ou base64 brut de l'image. Les pièces jointes d'une conversation ne sont pas transmises automatiquement au serveur : lisez le fichier et transmettez son base64, sa data URL ou son URL publique.
2. Précisez éventuellement width (défaut 48, 1 à 256), height (déduite du ratio si omise), fit (contain/cover/fill), background ("keep" par défaut, "auto" pour détourer le fond des bords, ou "#RRGGBB"), backgroundTolerance (défaut 12), maxColors (défaut 16), dithering (défaut false) et trim (défaut true).
3. L'outil renvoie un aperçu PNG (bloc image MCP) et la grille (rows + legend). Inspectez l'aperçu : si le dessin est déformé, trop détaillé ou pollué par le fond, ajustez les paramètres et rappelez convert_image avant de publier.
4. Appelez preview_pattern (slug d'un modèle existant, cells, ou rows + legend) pour vérifier visuellement une grille ou un modèle sans rien modifier.
5. Publiez le résultat avec create_pattern en réutilisant rows et legend renvoyés par convert_image, avec name, description et tags.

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

function imageResult(payload: unknown, png: Buffer): CallToolResult {
  return {
    content: [
      { type: "text", text: JSON.stringify(payload, null, 2) },
      { type: "image", data: png.toString("base64"), mimeType: "image/png" },
    ],
  };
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
 * Construit un serveur MCP neuf avec les huit outils de l'atelier.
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

  server.registerTool(
    "convert_image",
    {
      title: "Convertir une image en grille de perles",
      description:
        "Charge une image (URL http(s) publique, data URL data:image/...;base64,... ou chaîne base64 brute), la redimensionne à la taille de grille voulue, la détoure éventuellement puis la quantifie vers les 40 teintes de la palette. Renvoie un aperçu PNG (bloc image MCP) à inspecter, la grille en rows + legend prête pour create_pattern, les statistiques et des notes. Les pièces jointes d'une conversation ne sont pas transmises automatiquement : fournissez l'image dans source. Les URL distantes sont limitées aux adresses publiques (10 Mo et 15 s maximum).",
      inputSchema: {
        source: z
          .string()
          .trim()
          .min(1)
          .describe(
            "Image à convertir : URL http(s) publique, data URL (data:image/png;base64,...) ou chaîne base64 brute (contenu du fichier image).",
          ),
        width: z
          .number()
          .int()
          .min(1)
          .max(MAX_GRID_WIDTH)
          .optional()
          .describe(
            `Largeur de la grille en perles, de 1 à ${MAX_GRID_WIDTH} (défaut ${DEFAULT_CONVERT_WIDTH}). La hauteur est déduite du ratio de l'image si elle est omise.`,
          ),
        height: z
          .number()
          .int()
          .min(1)
          .max(MAX_GRID_HEIGHT)
          .optional()
          .describe(
            `Hauteur de la grille en perles, de 1 à ${MAX_GRID_HEIGHT} (optionnelle). Quand width et height sont fournis, fit décide du recadrage ou des marges.`,
          ),
        fit: z
          .enum(["contain", "cover", "fill"])
          .optional()
          .describe(
            "Ajustement de l'image dans la grille : contain (défaut) conserve le ratio avec des marges transparentes, cover remplit en recadrant, fill étire.",
          ),
        background: z
          .string()
          .trim()
          .min(1)
          .max(16)
          .optional()
          .describe(
            'Fond à retirer : "keep" (défaut, fond conservé), "auto" (détection de la couleur dominante des bords) ou "#RRGGBB" (retrait depuis les bords uniquement).',
          ),
        backgroundTolerance: z
          .number()
          .min(0)
          .max(50)
          .optional()
          .describe(
            `Tolérance du détourage dans l'espace Lab (CIE76), de 0 à 50 (défaut ${DEFAULT_BACKGROUND_TOLERANCE}).`,
          ),
        maxColors: z
          .number()
          .int()
          .min(1)
          .max(40)
          .optional()
          .describe(
            `Nombre maximal de teintes de perles conservées, de 1 à 40 (défaut ${DEFAULT_MAX_COLORS}). Les teintes les plus représentées sont gardées.`,
          ),
        dithering: z
          .boolean()
          .optional()
          .describe("Diffusion d'erreur Floyd–Steinberg pour simuler des dégradés (défaut false)."),
        trim: z
          .boolean()
          .optional()
          .describe("Recadre les marges entièrement vides de la grille obtenue (défaut true)."),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const result = await convertImageToCells({
          source: args.source,
          width: args.width,
          height: args.height,
          fit: args.fit,
          background: args.background,
          backgroundTolerance: args.backgroundTolerance,
          maxColors: args.maxColors,
          dithering: args.dithering,
          trim: args.trim,
        });
        const { width, height } = getGridDimensions(result.cells);
        const analysis = analyzeCells(result.cells);
        const { rows, legend } = cellsToSymbolRows(result.cells);
        return imageResult(
          {
            message: `Image convertie en grille ${width} × ${height} : ${analysis.beads} perles, ${analysis.colors} teintes. Inspectez l'aperçu PNG, ajustez les paramètres si besoin, puis créez le modèle avec rows et legend.`,
            source: {
              width: result.sourceWidth,
              height: result.sourceHeight,
              format: result.sourceFormat,
            },
            grid: { width, height, size: `${width}x${height}` },
            beads: analysis.beads,
            colors: analysis.colors,
            palette: analysis.usage,
            parameters: {
              fit: args.fit ?? "contain",
              background: args.background ?? "keep",
              backgroundTolerance: args.backgroundTolerance ?? DEFAULT_BACKGROUND_TOLERANCE,
              maxColors: args.maxColors ?? DEFAULT_MAX_COLORS,
              dithering: args.dithering ?? false,
              trim: args.trim ?? true,
            },
            notes: result.notes,
            rows,
            legend,
            preview: {
              width: result.preview.width,
              height: result.preview.height,
              scale: result.preview.scale,
              mimeType: "image/png",
            },
          },
          result.preview.png,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "preview_pattern",
    {
      title: "Prévisualiser un modèle ou une grille",
      description:
        "Génère un aperçu PNG (bloc image MCP) d'un modèle existant (slug), d'une grille proposée (cells) ou d'une grille au format symboles (rows + legend). Utilisez-le pour contrôler visuellement un dessin avant de le publier ou après l'avoir modifié. Ne modifie rien.",
      inputSchema: {
        slug: z.string().trim().min(1).optional().describe("Slug d'un modèle publié à prévisualiser."),
        cells: z
          .array(z.array(z.string().nullable()).max(MAX_GRID_WIDTH))
          .max(MAX_GRID_HEIGHT)
          .optional()
          .describe("Grille proposée : matrice rectangulaire de codes de perle (01 à 40) ou null."),
        rows: z
          .array(z.string())
          .max(MAX_GRID_HEIGHT)
          .optional()
          .describe("Grille proposée au format symboles (une ligne par rangée, « . » pour le vide), avec legend."),
        legend: z
          .record(z.string(), z.string())
          .optional()
          .describe("Légende symbole → code de perle (01–40) ou hexadécimal #RRGGBB, requise avec rows."),
        scale: z
          .number()
          .int()
          .min(1)
          .max(32)
          .optional()
          .describe(
            "Taille en pixels de chaque perle dans l'aperçu (1 à 32). Par défaut, calculée pour rester lisible sans dépasser 1024 px de côté.",
          ),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug, cells, rows, legend, scale }) => {
      try {
        const sources = [
          slug !== undefined,
          cells !== undefined,
          rows !== undefined || legend !== undefined,
        ].filter(Boolean).length;
        if (sources === 0) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Précisez une source : slug (modèle existant), cells (grille proposée), ou rows + legend.",
              },
            ],
          };
        }
        if (sources > 1) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Fournissez une seule source à la fois : slug, cells, ou rows + legend.",
              },
            ],
          };
        }
        if (legend !== undefined && rows === undefined) {
          return {
            isError: true,
            content: [{ type: "text", text: "legend n'est acceptée qu'avec rows." }],
          };
        }

        let grid: Cells;
        let notes: string[] = [];
        let source: Record<string, unknown>;
        if (slug !== undefined) {
          const pattern = await getPatternBySlug(slug);
          if (!pattern) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `Aucun modèle ne correspond au slug « ${slug} ». Utilisez list_patterns pour voir les slugs disponibles.`,
                },
              ],
            };
          }
          grid = pattern.cells;
          source = { type: "pattern", slug: pattern.slug, name: pattern.name };
        } else if (cells !== undefined) {
          const normalized = normalizeCells(cells);
          if (normalized.issues.length > 0) throw new PatternValidationError(normalized.issues);
          grid = normalized.cells;
          source = { type: "cells" };
        } else {
          const compiled = compileGrid(rows, legend);
          grid = compiled.cells;
          notes = compiled.notes;
          source = { type: "rows" };
        }

        if (isEmptyCells(grid)) {
          throw new AppError("La grille est entièrement vide : aucun aperçu à générer.", 400);
        }
        const { width, height } = getGridDimensions(grid);
        const analysis = analyzeCells(grid);
        const preview = await renderCellsPng(grid, scale);
        return imageResult(
          {
            message: `Aperçu de la grille ${width} × ${height} (${analysis.beads} perles, ${analysis.colors} teintes).`,
            source,
            width,
            height,
            size: `${width}x${height}`,
            beads: analysis.beads,
            colors: analysis.colors,
            palette: analysis.usage,
            notes,
            preview: {
              width: preview.width,
              height: preview.height,
              scale: preview.scale,
              mimeType: "image/png",
            },
          },
          preview.png,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
