import { ImageProcessingError, isAppError } from "@/lib/errors";
import { analyzeCells, getGridDimensions } from "@/lib/grid";
import { readFormData } from "@/lib/http";
import type { ImageFit } from "@/lib/image-conversion";
import {
  convertImageBuffer,
  MAX_IMAGE_BYTES,
  renderCellsPng,
} from "@/lib/image-pipeline";
import { enforceRateLimit, uploadRequestLimiter } from "@/lib/security";
import { MAX_GRID_HEIGHT, MAX_GRID_WIDTH } from "@/lib/types";

const MAX_MULTIPART_OVERHEAD = 1024 * 1024;
const MAX_CONVERT_BODY_BYTES = MAX_IMAGE_BYTES + MAX_MULTIPART_OVERHEAD;
const RATE_LIMIT = {
  bucket: "convert-image",
  perIp: { limit: 30, windowMs: 60_000 },
  global: { limit: 120, windowMs: 60_000 },
};
const FIELD_LABELS: Record<string, string> = {
  width: "largeur",
  height: "hauteur",
  backgroundTolerance: "tolérance du fond",
  maxColors: "nombre maximal de teintes",
};

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

function parseNumberField(
  form: FormData,
  name: keyof typeof FIELD_LABELS,
  min: number,
  max: number,
  integer = true,
): number | undefined {
  const raw = form.get(name);
  if (raw === null) return undefined;
  if (typeof raw !== "string") {
    throw new ImageProcessingError(`Le paramètre « ${FIELD_LABELS[name]} » est invalide.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed) || !Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < min || value > max) {
    throw new ImageProcessingError(
      `Le paramètre « ${FIELD_LABELS[name]} » doit être ${integer ? "un entier" : "un nombre"} entre ${min} et ${max}.`,
    );
  }
  return value;
}

function parseFitField(form: FormData): ImageFit | undefined {
  const raw = form.get("fit");
  if (raw === null) return undefined;
  if (typeof raw !== "string") {
    throw new ImageProcessingError("Le paramètre « ajustement » est invalide.");
  }
  const value = raw.trim();
  if (!value) return undefined;
  if (value === "contain" || value === "cover" || value === "fill") return value;
  throw new ImageProcessingError(
    "Le paramètre « ajustement » doit valoir contain, cover ou fill.",
  );
}

function parseBackgroundField(form: FormData): string | undefined {
  const raw = form.get("background");
  if (raw === null) return undefined;
  if (typeof raw !== "string") {
    throw new ImageProcessingError("Le paramètre « fond » est invalide.");
  }
  const value = raw.trim();
  return value || undefined;
}

function parseBooleanField(form: FormData, name: string, label: string): boolean | undefined {
  const raw = form.get(name);
  if (raw === null) return undefined;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new ImageProcessingError(`Le paramètre « ${label} » doit valoir true ou false.`);
}

/**
 * Convertit une image envoyée depuis l'atelier (multipart/form-data, champ
 * « image » + réglages optionnels) avec le même pipeline que l'outil MCP
 * convert_image : renvoie la grille, les statistiques, les notes et un aperçu PNG.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, RATE_LIMIT);
    return await uploadRequestLimiter.run(async () => {
      const contentLength = Number(request.headers.get("content-length") ?? "");
      if (Number.isFinite(contentLength) && contentLength > MAX_CONVERT_BODY_BYTES) {
        return jsonError(
          413,
          `L'image dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
        );
      }

      const form = await readFormData(request, MAX_CONVERT_BODY_BYTES);
      const image = form.get("image");
      if (!(image instanceof File)) {
        throw new ImageProcessingError(
          "Image manquante : joignez un fichier image dans le champ « image ».",
        );
      }
      if (image.size === 0) {
        throw new ImageProcessingError("Le fichier image est vide.");
      }
      if (image.size > MAX_IMAGE_BYTES) {
        return jsonError(
          413,
          `L'image dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
        );
      }

      const width = parseNumberField(form, "width", 1, MAX_GRID_WIDTH);
      const height = parseNumberField(form, "height", 1, MAX_GRID_HEIGHT);
      const fit = parseFitField(form);
      const background = parseBackgroundField(form);
      const backgroundTolerance = parseNumberField(form, "backgroundTolerance", 0, 50, false);
      const maxColors = parseNumberField(form, "maxColors", 1, 40);
      const dithering = parseBooleanField(form, "dithering", "tramage");
      const trim = parseBooleanField(form, "trim", "recadrage des marges");

      const buffer = Buffer.from(await image.arrayBuffer());
      const converted = await convertImageBuffer(buffer, {
        width,
        height,
        fit,
        background,
        backgroundTolerance,
        maxColors,
        dithering,
        trim,
      });

      const { width: gridWidth, height: gridHeight } = getGridDimensions(converted.cells);
      const analysis = analyzeCells(converted.cells);
      const preview = await renderCellsPng(converted.cells);

      return Response.json({
        cells: converted.cells,
        notes: converted.notes,
        source: {
          width: converted.sourceWidth,
          height: converted.sourceHeight,
          format: converted.sourceFormat,
        },
        grid: { width: gridWidth, height: gridHeight, size: `${gridWidth}x${gridHeight}` },
        beads: analysis.beads,
        colors: analysis.colors,
        palette: analysis.usage,
        preview: {
          dataUrl: `data:image/png;base64,${preview.png.toString("base64")}`,
          width: preview.width,
          height: preview.height,
          scale: preview.scale,
          mimeType: "image/png",
        },
      });
    });
  } catch (error) {
    if (isAppError(error)) {
      return jsonError(error.status, error.message);
    }
    console.error("[atelier-29:convert-image]", error);
    return jsonError(
      500,
      "La conversion de l'image a échoué. Réessayez avec une autre image.",
    );
  }
}
