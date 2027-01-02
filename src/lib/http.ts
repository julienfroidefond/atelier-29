import { isAppError, PayloadError } from "./errors";
import { MAX_JSON_BODY_BYTES, readRequestBodyBytes } from "./security";

/** Réponse JSON d'erreur homogène pour les routes /api/patterns. */
export function apiErrorResponse(error: unknown): Response {
  if (isAppError(error)) {
    const headers = error.status === 429 ? { "Retry-After": "60" } : undefined;
    return Response.json(
      { error: error.message, issues: error.issues },
      { status: error.status, headers },
    );
  }
  console.error("[atelier-29:api]", error);
  return Response.json({ error: "Erreur interne du serveur. Réessayez dans un instant." }, { status: 500 });
}

/**
 * Lit un corps JSON (taille plafonnée, y compris en chunked) et lève une
 * AppError 413 s'il est trop volumineux ou une PayloadError (400) s'il est
 * absent ou mal formé.
 */
export async function readJsonBody(
  request: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<unknown> {
  const bytes = await readRequestBodyBytes(request, maxBytes);
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(text);
  } catch {
    throw new PayloadError();
  }
}

/**
 * Lit un formulaire multipart (taille plafonnée, y compris sans Content-Length)
 * et lève une AppError 413 trop volumineux ou une PayloadError (400) s'il est
 * illisible.
 */
export async function readFormData(
  request: Request,
  maxBytes: number,
): Promise<FormData> {
  const bytes = await readRequestBodyBytes(request, maxBytes);
  const contentType = request.headers.get("content-type");
  if (!contentType) {
    throw new PayloadError("Le corps de la requête doit être un formulaire multipart valide.");
  }
  try {
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return await new Response(buffer, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new PayloadError("Le corps de la requête doit être un formulaire multipart valide.");
  }
}
