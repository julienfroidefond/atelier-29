import { isAppError, PayloadError } from "./errors";

/** Réponse JSON d'erreur homogène pour les routes /api/patterns. */
export function apiErrorResponse(error: unknown): Response {
  if (isAppError(error)) {
    return Response.json({ error: error.message, issues: error.issues }, { status: error.status });
  }
  console.error("[atelier-29:api]", error);
  return Response.json({ error: "Erreur interne du serveur. Réessayez dans un instant." }, { status: 500 });
}

/** Lit un corps JSON et lève une PayloadError (400) s'il est absent ou mal formé. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new PayloadError();
  }
}

/** Lit un formulaire multipart et lève une PayloadError (400) s'il est illisible. */
export async function readFormData(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new PayloadError("Le corps de la requête doit être un formulaire multipart valide.");
  }
}
