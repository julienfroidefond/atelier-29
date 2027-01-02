import { connection } from "next/server";
import { PatternNotFoundError } from "@/lib/errors";
import { apiErrorResponse, readJsonBody } from "@/lib/http";
import { deletePatternBySlug, updatePatternFromPayload } from "@/lib/pattern-service";
import { getPatternBySlug, summarizePattern } from "@/lib/repository";
import { enforceRateLimit, mutationRequestLimiter } from "@/lib/security";

const WRITE_RATE_LIMIT = {
  bucket: "patterns-write",
  perIp: { limit: 60, windowMs: 60_000 },
  global: { limit: 600, windowMs: 60_000 },
};

/**
 * GET    /api/patterns/[slug]  → modèle complet
 * PUT    /api/patterns/[slug]  → mise à jour (totale ou partielle)
 * PATCH  /api/patterns/[slug]  → identique à PUT
 * DELETE /api/patterns/[slug]  → suppression
 */

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, { params }: RouteParams): Promise<Response> {
  await connection();
  try {
    const { slug } = await params;
    const pattern = await getPatternBySlug(slug);
    if (!pattern) throw new PatternNotFoundError(slug);
    return Response.json({ pattern, summary: summarizePattern(pattern) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

async function update(request: Request, { params }: RouteParams): Promise<Response> {
  try {
    enforceRateLimit(request, WRITE_RATE_LIMIT);
    return await mutationRequestLimiter.run(async () => {
      const { slug } = await params;
      const payload = await readJsonBody(request);
      const { pattern, notes } = await updatePatternFromPayload(slug, payload);
      return Response.json({ pattern, summary: summarizePattern(pattern), notes });
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export const PUT = update;
export const PATCH = update;

export async function DELETE(request: Request, { params }: RouteParams): Promise<Response> {
  try {
    enforceRateLimit(request, WRITE_RATE_LIMIT);
    return await mutationRequestLimiter.run(async () => {
      const { slug } = await params;
      await deletePatternBySlug(slug);
      return new Response(null, { status: 204 });
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
