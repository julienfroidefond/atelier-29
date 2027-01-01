import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createAtelierMcpServer, MCP_SERVER_VERSION } from "../mcp";

interface ToolJson {
  message: string;
  source: unknown;
  grid?: { width: number; height: number; size: string };
  width?: number;
  height?: number;
  size?: string;
  beads: number;
  colors: number;
  rows?: string[];
  legend?: Record<string, string>;
  notes: string[];
  preview: { width: number; height: number; scale: number; mimeType: string };
}

function jsonPayload(result: CallToolResult): ToolJson {
  const text = result.content.find((entry) => entry.type === "text");
  if (!text || text.type !== "text") throw new Error("Bloc texte attendu");
  return JSON.parse(text.text) as ToolJson;
}

function imageBlock(result: CallToolResult) {
  const image = result.content.find((entry) => entry.type === "image");
  if (!image || image.type !== "image") throw new Error("Bloc image attendu");
  return image;
}

describe("serveur MCP — outils d'image", () => {
  let client: Client;
  let server: ReturnType<typeof createAtelierMcpServer>;
  let pngBase64: string;

  beforeAll(async () => {
    const white = await sharp({
      create: { width: 24, height: 16, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();
    const red = await sharp({
      create: { width: 12, height: 8, channels: 3, background: { r: 214, g: 58, b: 46 } },
    })
      .png()
      .toBuffer();
    const composed = await sharp(white)
      .composite([{ input: red, left: 6, top: 4 }])
      .png()
      .toBuffer();
    pngBase64 = composed.toString("base64");

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    server = createAtelierMcpServer();
    client = new Client({ name: "atelier29-test", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterAll(async () => {
    await client.close();
    await server.close();
  });

  it("expose 8 outils, dont convert_image et preview_pattern, avec la version 1.2.0", async () => {
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    expect(names).toEqual([
      "list_palette",
      "list_patterns",
      "get_pattern",
      "create_pattern",
      "update_pattern",
      "delete_pattern",
      "convert_image",
      "preview_pattern",
    ]);

    const convert = listed.tools.find((tool) => tool.name === "convert_image")!;
    expect(convert.annotations?.readOnlyHint).toBe(true);
    expect(convert.annotations?.idempotentHint).toBe(true);
    expect(convert.annotations?.openWorldHint).toBe(true);

    const preview = listed.tools.find((tool) => tool.name === "preview_pattern")!;
    expect(preview.annotations?.readOnlyHint).toBe(true);
    expect(preview.annotations?.openWorldHint).toBe(false);

    const info = client.getServerVersion();
    expect(info?.version).toBe(MCP_SERVER_VERSION);
    expect(MCP_SERVER_VERSION).toBe("1.2.0");
    expect(server.isConnected()).toBe(true);
  });

  it("convertit une image base64 en grille avec aperçu PNG, puis la publie", async () => {
    const converted = await client.callTool({
      name: "convert_image",
      arguments: {
        source: pngBase64,
        width: 12,
        background: "auto",
        maxColors: 4,
        trim: true,
      },
    });
    expect(converted.isError).toBeFalsy();
    const payload = jsonPayload(converted as CallToolResult);
    expect(payload.source).toEqual({ width: 24, height: 16, format: "png" });
    expect(payload.grid).toEqual({ width: 6, height: 4, size: "6x4" });
    expect(payload.beads).toBe(24);
    expect(payload.notes.some((note) => note.includes("Fond retiré automatiquement"))).toBe(true);
    expect(payload.rows).toHaveLength(4);
    expect(payload.rows!.every((row) => row.length === 6)).toBe(true);
    expect(Object.keys(payload.legend!)).toHaveLength(payload.colors);
    expect(payload.colors).toBeGreaterThanOrEqual(1);
    expect(payload.colors).toBeLessThanOrEqual(4);
    expect(payload.preview.mimeType).toBe("image/png");
    expect(payload.preview.width).toBe(6 * payload.preview.scale);
    expect(payload.preview.height).toBe(4 * payload.preview.scale);

    const block = imageBlock(converted as CallToolResult);
    expect(block.mimeType).toBe("image/png");
    const metadata = await sharp(Buffer.from(block.data, "base64")).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.width).toBe(payload.preview.width);
    expect(metadata.height).toBe(payload.preview.height);

    const created = await client.callTool({
      name: "create_pattern",
      arguments: {
        name: "Test MCP image",
        description: "Modèle créé depuis convert_image dans les tests.",
        rows: payload.rows,
        legend: payload.legend,
        tags: ["test"],
      },
    });
    expect(created.isError).toBeFalsy();
    const createdText = (created as CallToolResult).content.find((entry) => entry.type === "text");
    if (!createdText || createdText.type !== "text") throw new Error("Bloc texte attendu");
    const createdPayload = JSON.parse(createdText.text) as { pattern: { slug: string } };

    const preview = await client.callTool({
      name: "preview_pattern",
      arguments: { slug: createdPayload.pattern.slug },
    });
    expect(preview.isError).toBeFalsy();
    const previewPayload = jsonPayload(preview as CallToolResult);
    expect(previewPayload.size).toBe("6x4");
    expect(previewPayload.beads).toBe(24);
    expect(imageBlock(preview as CallToolResult).mimeType).toBe("image/png");
  });

  it("accepte une data URL et une grille cells/rows dans preview_pattern", async () => {
    const dataUrl = `data:image/png;base64,${pngBase64}`;
    const converted = await client.callTool({
      name: "convert_image",
      arguments: { source: dataUrl, width: 8, background: "keep", trim: false },
    });
    expect(converted.isError).toBeFalsy();
    const payload = jsonPayload(converted as CallToolResult);
    expect(payload.grid).toEqual({ width: 8, height: 5, size: "8x5" });

    const fromRows = await client.callTool({
      name: "preview_pattern",
      arguments: { rows: ["R.R", ".R."], legend: { R: "10" }, scale: 8 },
    });
    expect(fromRows.isError).toBeFalsy();
    const rowsPayload = jsonPayload(fromRows as CallToolResult);
    expect(rowsPayload.size).toBe("3x2");
    expect(rowsPayload.preview).toEqual({
      width: 24,
      height: 16,
      scale: 8,
      mimeType: "image/png",
    });

    const fromCells = await client.callTool({
      name: "preview_pattern",
      arguments: { cells: [["10", null], [null, "01"]], scale: 4 },
    });
    expect(fromCells.isError).toBeFalsy();
    expect(jsonPayload(fromCells as CallToolResult).beads).toBe(2);
  });

  it("renvoie des erreurs explicites pour les entrées invalides", async () => {
    const missing = await client.callTool({ name: "preview_pattern", arguments: {} });
    expect(missing.isError).toBe(true);
    expect((missing as CallToolResult).content[0]).toMatchObject({ type: "text" });

    const multiple = await client.callTool({
      name: "preview_pattern",
      arguments: { slug: "renard-curieux", cells: [["10"]] },
    });
    expect(multiple.isError).toBe(true);

    const legendAlone = await client.callTool({
      name: "preview_pattern",
      arguments: { legend: { R: "10" } },
    });
    expect(legendAlone.isError).toBe(true);

    const unknownSlug = await client.callTool({
      name: "preview_pattern",
      arguments: { slug: "modele-inexistant" },
    });
    expect(unknownSlug.isError).toBe(true);

    const emptyGrid = await client.callTool({
      name: "preview_pattern",
      arguments: { cells: [[null, null]] },
    });
    expect(emptyGrid.isError).toBe(true);

    const badSource = await client.callTool({
      name: "convert_image",
      arguments: { source: "ftp://example.com/image.png" },
    });
    expect(badSource.isError).toBe(true);
    const badText = (badSource as CallToolResult).content.find((entry) => entry.type === "text");
    if (!badText || badText.type !== "text") throw new Error("Bloc texte attendu");
    expect(badText.text).toContain("Source d'image non prise en charge");

    const localSource = await client.callTool({
      name: "convert_image",
      arguments: { source: "http://127.0.0.1/image.png" },
    });
    expect(localSource.isError).toBe(true);
  });
});
