import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createAtelierMcpServer } from "@/lib/mcp";

/**
 * Endpoint MCP HTTP Streamable (sans session) : /api/mcp
 *
 * Chaque requête POST crée un serveur et un transport éphémères. C'est le mode
 * recommandé pour un déploiement serverless et pour les clients MCP distants.
 * Si MCP_AUTH_TOKEN est défini, l'en-tête « Authorization: Bearer <jeton> » est exigé.
 */

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function jsonRpcError(status: number, code: number, message: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...extraHeaders },
  });
}

function isAuthorized(request: Request): boolean {
  const expected = process.env.MCP_AUTH_TOKEN?.trim();
  if (!expected) return true;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return Boolean(match && match[1] === expected);
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return jsonRpcError(401, -32001, "Authentification requise : en-tête Authorization Bearer manquant ou invalide.", {
      "WWW-Authenticate": 'Bearer realm="atelier-29"',
    });
  }

  const server = createAtelierMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    return withCors(response);
  } catch (error) {
    console.error("[atelier-29:mcp-http]", error);
    return jsonRpcError(500, -32603, "Erreur interne du serveur MCP.");
  } finally {
    try {
      await server.close();
    } catch {
      // Transport déjà fermé.
    }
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
