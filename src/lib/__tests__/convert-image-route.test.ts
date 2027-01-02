import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { POST } from "@/app/api/convert-image/route";

async function samplePng(): Promise<Buffer> {
  return sharp({
    create: { width: 2, height: 2, channels: 4, background: { r: 207, g: 58, b: 43, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

function formWithImage(png: Buffer, fields: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append("image", new File([new Uint8Array(png)], "sample.png", { type: "image/png" }));
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
}

function postMultipart(form: FormData): Promise<Response> {
  return POST(
    new Request("http://localhost/api/convert-image", {
      method: "POST",
      body: form,
    }),
  );
}

describe("POST /api/convert-image", () => {
  it("convertit une image multipart en grille et aperçu PNG", async () => {
    const response = await postMultipart(
      formWithImage(await samplePng(), {
        width: "2",
        height: "2",
        fit: "fill",
        background: "keep",
        maxColors: "8",
        dithering: "false",
        trim: "false",
      }),
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.grid).toEqual({ width: 2, height: 2, size: "2x2" });
    expect(data.cells).toHaveLength(2);
    expect(data.cells[0]).toHaveLength(2);
    expect(data.beads).toBe(4);
    expect(data.colors).toBeGreaterThanOrEqual(1);
    expect(data.preview.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(data.source).toEqual({ width: 2, height: 2, format: "png" });
  });

  it("refuse une requête sans fichier image", async () => {
    const form = new FormData();
    form.append("width", "16");
    const response = await postMultipart(form);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("Image manquante") });
  });

  it("refuse un réglage invalide", async () => {
    const response = await postMultipart(
      formWithImage(await samplePng(), { width: "9999" }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("largeur"),
    });
  });
});
