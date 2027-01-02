import { describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { createPatternComment } from "../comments";
import { getDb } from "../db";
import { AppError } from "../errors";
import { clampPreviewScale, renderCellsRgba } from "../image-conversion";
import { isBlockedAddress } from "../image-pipeline";
import { countPatterns, createPattern } from "../repository";
import {
  enforceRateLimit,
  MAX_MCP_BODY_BYTES,
  readRequestBodyBytes,
  safeTokenEquals,
} from "../security";

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function streamedRequest(chunks: string[], headers: Record<string, string> = {}): Request {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Request("http://localhost/stream", {
    method: "POST",
    body,
    headers,
    duplex: "half",
  } as RequestInit);
}

function mcpRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const INITIALIZE_BODY = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "security-test", version: "1.0.0" },
  },
};

describe("lecture bornée des corps de requête", () => {
  it("lit un flux chunked dans la limite", async () => {
    const bytes = await readRequestBodyBytes(streamedRequest(["bon", "jour"]), 64);
    expect(new TextDecoder().decode(bytes)).toBe("bonjour");
  });

  it("refuse un Content-Length trop grand sans lire le corps", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      headers: { "content-length": "1000" },
    });
    await expect(readRequestBodyBytes(request, 100)).rejects.toMatchObject({ status: 413 });
  });

  it("refuse un flux chunked qui dépasse la limite", async () => {
    const request = streamedRequest(["a".repeat(60), "b".repeat(60)]);
    await expect(readRequestBodyBytes(request, 100)).rejects.toMatchObject({ status: 413 });
  });
});

describe("limitation de débit", () => {
  it("applique le quota par IP puis le plafond global", () => {
    const bucket = `test-${Date.now()}-${Math.random()}`;
    const policy = {
      bucket,
      perIp: { limit: 2, windowMs: 60_000 },
      global: { limit: 50, windowMs: 60_000 },
    };
    const ip = "198.51.100.10";
    const make = () =>
      new Request("http://localhost/api/patterns", { headers: { "x-forwarded-for": ip } });

    enforceRateLimit(make(), policy);
    enforceRateLimit(make(), policy);
    expect(() => enforceRateLimit(make(), policy)).toThrowError(AppError);
    try {
      enforceRateLimit(make(), policy);
    } catch (error) {
      expect(isAppErrorWithStatus(error, 429)).toBe(true);
    }
  });

  it("applique le plafond global entre plusieurs IP", () => {
    const bucket = `test-global-${Date.now()}-${Math.random()}`;
    const policy = {
      bucket,
      perIp: { limit: 10, windowMs: 60_000 },
      global: { limit: 2, windowMs: 60_000 },
    };
    const make = (ip: string) =>
      new Request("http://localhost/api/patterns", { headers: { "x-forwarded-for": ip } });

    enforceRateLimit(make("198.51.100.11"), policy);
    enforceRateLimit(make("198.51.100.12"), policy);
    try {
      enforceRateLimit(make("198.51.100.13"), policy);
      throw new Error("Le plafond global aurait dû bloquer la requête.");
    } catch (error) {
      expect(isAppErrorWithStatus(error, 429)).toBe(true);
    }
  });
});

function isAppErrorWithStatus(error: unknown, status: number): boolean {
  return error instanceof AppError && error.status === status;
}

describe("authentification MCP", () => {
  it("compare les jetons sans fuite triviale", () => {
    expect(safeTokenEquals("secret", "secret")).toBe(true);
    expect(safeTokenEquals("secret", "secrex")).toBe(false);
    expect(safeTokenEquals("secret", "secre")).toBe(false);
  });

  it("plafonne le corps MCP à 16 Mo", async () => {
    expect(MAX_MCP_BODY_BYTES).toBe(16 * 1024 * 1024);
  });

  it("est fail-closed en production sans MCP_AUTH_TOKEN (503)", async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalToken = process.env.MCP_AUTH_TOKEN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.MCP_AUTH_TOKEN;
    try {
      const response = await mcpPost(mcpRequest(INITIALIZE_BODY));
      expect(response.status).toBe(503);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
      if (originalToken === undefined) delete process.env.MCP_AUTH_TOKEN;
      else process.env.MCP_AUTH_TOKEN = originalToken;
    }
  });

  it("exige le bon jeton en production et accepte le bon", async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalToken = process.env.MCP_AUTH_TOKEN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.MCP_AUTH_TOKEN = "jeton-de-test-securise";
    try {
      const missing = await mcpPost(mcpRequest(INITIALIZE_BODY));
      expect(missing.status).toBe(401);
      expect(missing.headers.get("www-authenticate")).toContain("Bearer");

      const wrong = await mcpPost(
        mcpRequest(INITIALIZE_BODY, { authorization: "Bearer mauvais-jeton" }),
      );
      expect(wrong.status).toBe(401);

      const valid = await mcpPost(
        mcpRequest(INITIALIZE_BODY, { authorization: "Bearer jeton-de-test-securise" }),
      );
      expect(valid.status).toBe(200);
      const payload = (await valid.json()) as { result?: { serverInfo?: { name?: string } } };
      expect(payload.result?.serverInfo?.name).toBeTruthy();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
      if (originalToken === undefined) delete process.env.MCP_AUTH_TOKEN;
      else process.env.MCP_AUTH_TOKEN = originalToken;
    }
  });

  it("reste accessible en développement sans jeton", async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalToken = process.env.MCP_AUTH_TOKEN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    delete process.env.MCP_AUTH_TOKEN;
    try {
      const response = await mcpPost(mcpRequest(INITIALIZE_BODY));
      expect(response.status).toBe(200);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
      if (originalToken === undefined) delete process.env.MCP_AUTH_TOKEN;
      else process.env.MCP_AUTH_TOKEN = originalToken;
    }
  });
});

describe("quotas de stockage", () => {
  it("plafonne les commentaires (507)", async () => {
    const original = process.env.ATELIER29_MAX_COMMENTS;
    const db = await getDb();
    const before = Number(
      (await db.execute("SELECT COUNT(*) AS total FROM pattern_comments")).rows[0]?.total ?? 0,
    );
    process.env.ATELIER29_MAX_COMMENTS = String(before + 1);
    try {
      await createPatternComment("renard-curieux", { message: "premier commentaire" });
      await expect(
        createPatternComment("renard-curieux", { message: "commentaire de trop" }),
      ).rejects.toMatchObject({ status: 507 });
    } finally {
      if (original === undefined) delete process.env.ATELIER29_MAX_COMMENTS;
      else process.env.ATELIER29_MAX_COMMENTS = original;
    }
  });

  it("plafonne le nombre de photos (507)", async () => {
    const original = process.env.ATELIER29_MAX_PHOTOS;
    const db = await getDb();
    const before = Number(
      (await db.execute("SELECT COUNT(*) AS total FROM pattern_photos")).rows[0]?.total ?? 0,
    );
    process.env.ATELIER29_MAX_PHOTOS = String(before + 1);
    try {
      await createPatternComment("renard-curieux", { photos: [{ data: PNG_BYTES }] });
      await expect(
        createPatternComment("renard-curieux", { photos: [{ data: PNG_BYTES }] }),
      ).rejects.toMatchObject({ status: 507 });
    } finally {
      if (original === undefined) delete process.env.ATELIER29_MAX_PHOTOS;
      else process.env.ATELIER29_MAX_PHOTOS = original;
    }
  });

  it("plafonne le volume total des photos (507)", async () => {
    const original = process.env.ATELIER29_MAX_UPLOAD_BYTES;
    const db = await getDb();
    const before = Number(
      (await db.execute("SELECT COALESCE(SUM(size), 0) AS bytes FROM pattern_photos")).rows[0]
        ?.bytes ?? 0,
    );
    process.env.ATELIER29_MAX_UPLOAD_BYTES = String(before + PNG_BYTES.byteLength);
    try {
      await createPatternComment("renard-curieux", { photos: [{ data: PNG_BYTES }] });
      await expect(
        createPatternComment("renard-curieux", { photos: [{ data: PNG_BYTES }] }),
      ).rejects.toMatchObject({ status: 507 });
    } finally {
      if (original === undefined) delete process.env.ATELIER29_MAX_UPLOAD_BYTES;
      else process.env.ATELIER29_MAX_UPLOAD_BYTES = original;
    }
  });

  it("plafonne le nombre de modèles (507)", async () => {
    const original = process.env.ATELIER29_MAX_PATTERNS;
    process.env.ATELIER29_MAX_PATTERNS = String(await countPatterns());
    try {
      await expect(
        createPattern({
          name: "Modèle hors quota",
          description: "",
          tags: [],
          cells: [["01"]],
        }),
      ).rejects.toMatchObject({ status: 507 });
    } finally {
      if (original === undefined) delete process.env.ATELIER29_MAX_PATTERNS;
      else process.env.ATELIER29_MAX_PATTERNS = original;
    }
  });
});

describe("aperçu PNG plafonné", () => {
  it("borne l'échelle explicite à 1024 px de côté", () => {
    expect(clampPreviewScale(256, 256, 32)).toBe(4);
    expect(clampPreviewScale(256, 64, 32)).toBe(4);
    expect(clampPreviewScale(16, 16, 32)).toBe(32);
    expect(clampPreviewScale(16, 16, 1)).toBe(1);
  });

  it("ne dépasse jamais 1024 px pour une grille 256 × 256 à l'échelle 32", () => {
    const cells = Array.from({ length: 256 }, () => Array.from({ length: 256 }, () => null));
    const rendered = renderCellsRgba(cells, 32);
    expect(rendered.width).toBe(1024);
    expect(rendered.height).toBe(1024);
    expect(rendered.data.byteLength).toBe(1024 * 1024 * 4);
  });
});

describe("plages IPv6 bloquées", () => {
  it("bloque les plages réservées et de transition ajoutées", () => {
    for (const address of [
      "2001::1",
      "2001:10::1",
      "2001:20::1",
      "3fff::1",
      "64:ff9b:1::1",
      "fec0::1",
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
    expect(isBlockedAddress("2001:4860:4860::8888")).toBe(false);
  });
});
