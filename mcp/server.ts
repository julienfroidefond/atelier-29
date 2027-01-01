import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { closeDb } from "../src/lib/db";
import { createAtelierMcpServer } from "../src/lib/mcp";

/**
 * Serveur MCP local (transport stdio) pour les clients qui lancent un
 * sous-processus : Claude Desktop, Claude Code, Codex, Cursor…
 *
 *   npm run mcp
 *
 * Toutes les traces vont sur stderr : stdout est réservé au protocole.
 */
async function main() {
  const server = createAtelierMcpServer();
  const transport = new StdioServerTransport();

  const shutdown = async () => {
    try {
      await server.close();
      await closeDb();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await server.connect(transport);
  console.error("[atelier-29] Serveur MCP stdio prêt — base partagée avec le site (data/atelier29.db ou Turso).");
}

main().catch((error) => {
  console.error("[atelier-29] Impossible de démarrer le serveur MCP stdio :", error);
  process.exit(1);
});
