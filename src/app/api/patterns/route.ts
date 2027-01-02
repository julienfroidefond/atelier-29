import { connection } from "next/server";
import { apiErrorResponse, readJsonBody } from "@/lib/http";
import { createPatternFromPayload } from "@/lib/pattern-service";
import { summarizePattern, listPatterns } from "@/lib/repository";
import { enforceRateLimit, mutationRequestLimiter } from "@/lib/security";

const WRITE_RATE_LIMIT = {
  bucket: "patterns-write",
  perIp: { limit: 60, windowMs: 60_000 },
  global: { limit: 600, windowMs: 60_000 },
};

/**
 * GET  /api/patterns?tag=&q=   → liste des modèles (résumés)
 * POST /api/patterns           → création d'un modèle
 *
 * Corps attendu pour POST : { name, description?, tags?, rows? + legend?, cells? }.
 */

export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const { searchParams } = new URL(request.url);
    const patterns = await listPatterns({
      tag: searchParams.get("tag") ?? undefined,
      q: searchParams.get("q") ?? undefined,
    });
    return Response.json({ total: patterns.length, patterns });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, WRITE_RATE_LIMIT);
    return await mutationRequestLimiter.run(async () => {
      const payload = await readJsonBody(request);
      const { pattern, notes } = await createPatternFromPayload(payload);
      return Response.json({ pattern, summary: summarizePattern(pattern), notes }, { status: 201 });
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
