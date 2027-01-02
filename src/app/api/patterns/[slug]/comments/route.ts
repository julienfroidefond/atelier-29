import { connection } from "next/server";
import {
  createPatternComment,
  listPatternComments,
  MAX_COMMENT_PHOTOS,
  MAX_PHOTO_BYTES,
  MAX_TOTAL_PHOTOS_BYTES,
} from "@/lib/comments";
import { AppError } from "@/lib/errors";
import { apiErrorResponse, readFormData } from "@/lib/http";
import { enforceRateLimit, uploadRequestLimiter } from "@/lib/security";

/**
 * GET  /api/patterns/[slug]/comments  → commentaires et photos du modèle
 * POST /api/patterns/[slug]/comments  → ajoute un commentaire (multipart)
 *
 * Champs multipart : author (optionnel), message (optionnel si photos), photos (0 à 4 fichiers).
 */

const MAX_COMMENT_BODY_BYTES = MAX_TOTAL_PHOTOS_BYTES + 1024 * 1024;
const RATE_LIMIT = {
  bucket: "comments-post",
  perIp: { limit: 20, windowMs: 10 * 60_000 },
  global: { limit: 120, windowMs: 10 * 60_000 },
};

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, { params }: RouteParams): Promise<Response> {
  await connection();
  try {
    const { slug } = await params;
    const comments = await listPatternComments(slug);
    return Response.json({ total: comments.length, comments });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteParams): Promise<Response> {
  try {
    enforceRateLimit(request, RATE_LIMIT);
    return await uploadRequestLimiter.run(async () => {
      const contentLength = Number(request.headers.get("content-length") ?? 0);
      if (Number.isFinite(contentLength) && contentLength > MAX_COMMENT_BODY_BYTES) {
        throw new AppError("Le total des photos dépasse la taille maximale de 32 Mo.", 413);
      }

      const { slug } = await params;
      const form = await readFormData(request, MAX_COMMENT_BODY_BYTES);
      const authorEntry = form.get("author");
      const messageEntry = form.get("message");
      const author = typeof authorEntry === "string" ? authorEntry : "";
      const message = typeof messageEntry === "string" ? messageEntry : "";

      const photos: { data: Uint8Array }[] = [];
      for (const entry of form.getAll("photos")) {
        if (typeof entry === "string" || entry.size === 0) continue;
        if (photos.length >= MAX_COMMENT_PHOTOS) {
          throw new AppError(`Vous pouvez ajouter jusqu'à ${MAX_COMMENT_PHOTOS} photos par commentaire.`);
        }
        if (entry.size > MAX_PHOTO_BYTES) {
          throw new AppError("Une photo dépasse la taille maximale de 8 Mo.");
        }
        photos.push({ data: new Uint8Array(await entry.arrayBuffer()) });
      }

      const comment = await createPatternComment(slug, { author, message, photos });
      return Response.json({ comment }, { status: 201 });
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
