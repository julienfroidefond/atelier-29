import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { isAppError } from "@/lib/errors";
import { createAtelierMcpServer } from "@/lib/mcp";
import {
  enforceRateLimit,
  MAX_MCP_BODY_BYTES,
  mcpRequestLimiter,
  readRequestBodyBytes,
  safeTokenEquals,
} from "@/lib/security";

/**
 * Endpoint MCP HTTP Streamable (sans session) : /api/mcp
 *
 * Chaque requête POST crée un serveur et un transport éphémères. C'est le mode
 * recommandé pour un déploiement serverless et pour les clients MCP distants.
 * En production, MCP_AUTH_TOKEN est obligatoire (fail-closed) : sans jeton, le
 * point d'accès répond 503. L'en-tête « Authorization: Bearer <jeton> » est
 * vérifié à temps constant.
 */

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

const RATE_LIMIT = {
  bucket: "mcp-http",
  perIp: { limit: 120, windowMs: 60_000 },
  global: { limit: 600, windowMs: 60_000 },
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function jsonRpcError(
  status: number,
  code: number,
  message: string,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...extraHeaders },
  });
}

function checkAuthorization(request: Request): Response | null {
  const expected = process.env.MCP_AUTH_TOKEN?.trim();
  if (!expected) {
    // Fail-closed en production : un endpoint MCP non protégé donne un accès
    // complet en lecture/écriture aux modèles et à la conversion d'images.
    if (process.env.NODE_ENV === "production") {
      return jsonRpcError(
        503,
        -32001,
        "Serveur MCP désactivé : MCP_AUTH_TOKEN n'est pas configuré sur le serveur.",
      );
    }
    return null;
  }
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match || !safeTokenEquals(match[1].trim(), expected)) {
    return jsonRpcError(
      401,
      -32001,
      "Authentification requise : en-tête Authorization Bearer manquant ou invalide.",
      { "WWW-Authenticate": 'Bearer realm="atelier-29"' },
    );
  }
  return null;
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, RATE_LIMIT);
    const unauthorized = checkAuthorization(request);
    if (unauthorized) return unauthorized;

    return await mcpRequestLimiter.run(async () => {
      // Lecture bornée (16 Mo max, y compris en chunked) avant de reconstruire
      // une requête que le transport MCP peut consommer.
      const body = await readRequestBodyBytes(request, MAX_MCP_BODY_BYTES);
      const headers = new Headers(request.headers);
      headers.set("content-length", String(body.byteLength));
      const buffer = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
      const boundedRequest = new Request(request.url, {
        method: "POST",
        headers,
        body: body.byteLength > 0 ? buffer : undefined,
      });

      const server = createAtelierMcpServer();
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      try {
        await server.connect(transport);
        const response = await transport.handleRequest(boundedRequest);
        return withCors(response);
      } finally {
        try {
          await server.close();
        } catch {
          // Transport déjà fermé.
        }
      }
    });
  } catch (error) {
    if (isAppError(error)) {
      return jsonRpcError(
        error.status,
        -32000,
        error.message,
        error.status === 429 ? { "Retry-After": "60" } : {},
      );
    }
    console.error("[atelier-29:mcp-http]", error);
    return jsonRpcError(500, -32603, "Erreur interne du serveur MCP.");
  }
}

export async function GET(): Promise<Response> {
  return jsonRpcError(
    405,
    -32000,
    "Méthode non autorisée : ce serveur MCP fonctionne sans session, envoyez les requêtes JSON-RPC en POST.",
    { Allow: "POST, OPTIONS" },
  );
}

export async function DELETE(): Promise<Response> {
  return jsonRpcError(405, -32000, "Méthode non autorisée : aucune session MCP à fermer (serveur sans état).", {
    Allow: "POST, OPTIONS",
  });
}
