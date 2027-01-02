"use client";

import { useState, useSyncExternalStore } from "react";
import { Globe, Terminal } from "lucide-react";
import { CopyButton } from "@/components/CopyButton";

type Transport = "http" | "stdio";

interface CodeBlockProps {
  code: string;
  language: string;
}

export function CodeBlock({ code, language }: CodeBlockProps) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-ink bg-ink text-[#f4eee2]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
        <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-[#f4eee2]/55">{language}</span>
        <CopyButton
          text={code}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-[#f4eee2]/80 transition-colors hover:border-white/50 hover:text-white"
        />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[0.76rem] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function McpSetup() {
  const [transport, setTransport] = useState<Transport>("http");
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "https://votre-site.fr",
  );

  const endpoint = `${origin}/api/mcp`;

  const httpConfig = JSON.stringify(
    {
      mcpServers: {
        "atelier-29": {
          type: "http",
          url: endpoint,
          headers: { Authorization: "Bearer VOTRE_JETON" },
        },
      },
    },
    null,
    2,
  );

  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        "atelier-29": {
          command: "npx",
          args: ["tsx", "/chemin/vers/atelier-29/mcp/server.ts"],
          env: {
            ATELIER29_DB_PATH: "/chemin/vers/atelier-29/data/atelier29.db",
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Mode de connexion MCP">
          <button
            type="button"
            role="tab"
            aria-selected={transport === "http"}
            onClick={() => setTransport("http")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 font-mono text-[0.68rem] uppercase tracking-[0.09em] transition-colors ${
              transport === "http" ? "bg-ink text-card" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Globe aria-hidden className="h-3.5 w-3.5" /> HTTP Streamable
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={transport === "stdio"}
            onClick={() => setTransport("stdio")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 font-mono text-[0.68rem] uppercase tracking-[0.09em] transition-colors ${
              transport === "stdio" ? "bg-ink text-card" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Terminal aria-hidden className="h-3.5 w-3.5" /> stdio local
          </button>
        </div>
        <p className="font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-faint">
          {transport === "http" ? "Sans état · JSON-RPC en POST" : "Sous-processus · npm run mcp"}
        </p>
      </div>

      {transport === "http" ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-line bg-paper/70 p-4">
            <p className="field-label">Adresse de l&apos;endpoint</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <code className="break-all font-mono text-sm font-medium text-ink">{endpoint}</code>
              <CopyButton text={endpoint} label="Copier l'URL" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              Le point d&apos;accès accepte uniquement <code className="font-mono text-ink">POST</code> (JSON-RPC 2.0),
              plus <code className="font-mono text-ink">OPTIONS</code> pour CORS. En production, la variable{" "}
              <code className="font-mono text-ink">MCP_AUTH_TOKEN</code> est obligatoire (sans elle, l&apos;endpoint
              répond 503) et l&apos;en-tête{" "}
              <code className="font-mono text-ink">Authorization: Bearer &lt;jeton&gt;</code> doit être envoyé.
              En développement local, le jeton peut être omis.
            </p>
          </div>
          <CodeBlock language="claude desktop / cursor / codex — http" code={httpConfig} />
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-line bg-paper/70 p-4">
            <p className="field-label">Depuis le dossier du projet</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-sm font-medium text-ink">npm run mcp</code>
              <CopyButton text="npm run mcp" label="Copier" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              Le serveur stdio partage la même base que le site (<code className="font-mono text-ink">data/atelier29.db</code>{" "}
              par défaut, ou <code className="font-mono text-ink">ATELIER29_DB_PATH</code>). Les journaux sont écrits sur
              stderr pour ne pas polluer le protocole. Adaptez le chemin absolu de <code className="font-mono text-ink">mcp/server.ts</code>{" "}
              dans la configuration de votre client.
            </p>
          </div>
          <CodeBlock language="claude desktop / cursor — stdio" code={stdioConfig} />
        </div>
      )}
    </div>
  );
}
