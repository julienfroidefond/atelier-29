import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { ImageProcessingError } from "../errors";
import {
  convertImageToCells,
  decodeImageBuffer,
  isBlockedAddress,
  loadImageSource,
  MAX_IMAGE_BYTES,
  renderCellsPng,
} from "../image-pipeline";

async function solidPng(
  width: number,
  height: number,
  rgb: { r: number; g: number; b: number },
): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: rgb } }).png().toBuffer();
}

describe("garde SSRF", () => {
  it("bloque les adresses privées, locales, réservées et de métadonnées", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it("autorise les adresses publiques", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "2606:4700:4700::1111"]) {
      expect(isBlockedAddress(address), address).toBe(false);
    }
    expect(isBlockedAddress("not-an-ip")).toBe(true);
  });

  it("refuse les protocoles non http(s) et les adresses locales", async () => {
    for (const source of [
      "",
      "ftp://example.com/image.png",
      "file:///etc/passwd",
      "http://127.0.0.1/image.png",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/image.png",
      "http://user:pass@example.com/image.png",
    ]) {
      await expect(loadImageSource(source), source).rejects.toBeInstanceOf(ImageProcessingError);
    }
    await expect(loadImageSource("http://localhost:9/image.png")).rejects.toBeInstanceOf(
      ImageProcessingError,
    );
  });
});

describe("chargement des sources d'image", () => {
  it("décode le base64 brut et les data URL", async () => {
    const png = await solidPng(4, 4, { r: 214, g: 58, b: 46 });
    const fromBase64 = await loadImageSource(png.toString("base64"));
    expect(fromBase64.equals(png)).toBe(true);

    const fromDataUrl = await loadImageSource(`data:image/png;base64,${png.toString("base64")}`);
    expect(fromDataUrl.equals(png)).toBe(true);

    const withWhitespace = await loadImageSource(`  ${png.toString("base64").replace(/(.{10})/g, "$1\n")}  `);
    expect(withWhitespace.equals(png)).toBe(true);
  });

  it("refuse les données invalides, les types non image et les images trop lourdes", async () => {
    await expect(loadImageSource("data:text/plain;base64,aGVsbG8=")).rejects.toBeInstanceOf(
      ImageProcessingError,
    );
    await expect(loadImageSource("data:image/png;base64,")).rejects.toBeInstanceOf(ImageProcessingError);
    await expect(loadImageSource("@@@ pas du base64 @@@")).rejects.toBeInstanceOf(ImageProcessingError);
    await expect(loadImageSource("data:image/png;base64,aGVsbG8")).resolves.toBeInstanceOf(Buffer);

    const oversized = "A".repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16);
    await expect(loadImageSource(oversized)).rejects.toBeInstanceOf(ImageProcessingError);
  });
});

describe("décodage et redimensionnement sharp", () => {
  it("déduit la hauteur du ratio quand elle est omise", async () => {
    const png = await solidPng(16, 8, { r: 214, g: 58, b: 46 });
    const decoded = await decodeImageBuffer(png, { width: 8 });
    expect(decoded.sourceWidth).toBe(16);
    expect(decoded.sourceHeight).toBe(8);
    expect(decoded.format).toBe("png");
    expect(decoded.image.width).toBe(8);
    expect(decoded.image.height).toBe(4);
  });

  it("gère les modes contain, cover et fill", async () => {
    const png = await solidPng(16, 8, { r: 214, g: 58, b: 46 });

    const contain = await decodeImageBuffer(png, { width: 4, height: 4, fit: "contain" });
    expect(contain.image.width).toBe(4);
    expect(contain.image.height).toBe(4);
    expect(contain.image.data[3]).toBe(0); // coin transparent (marge)
    expect(contain.image.data[((2 * 4 + 2) * 4) + 3]).toBe(255);

    const cover = await decodeImageBuffer(png, { width: 4, height: 4, fit: "cover" });
    expect(cover.image.data[3]).toBe(255);

    const fill = await decodeImageBuffer(png, { width: 4, height: 4, fit: "fill" });
    expect(fill.image.width).toBe(4);
    expect(fill.image.height).toBe(4);
    expect(fill.image.data[3]).toBe(255);
  });

  it("applique l'orientation EXIF avant de déduire les dimensions", async () => {
    const jpeg = await sharp({ create: { width: 8, height: 4, channels: 3, background: { r: 214, g: 58, b: 46 } } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const decoded = await decodeImageBuffer(jpeg, { width: 4 });
    expect(decoded.sourceWidth).toBe(4);
    expect(decoded.sourceHeight).toBe(8);
    expect(decoded.image.width).toBe(4);
    expect(decoded.image.height).toBe(8);
  });

  it("refuse les images trop hautes, les formats non gérés et les fichiers corrompus", async () => {
    const tall = await solidPng(2, 100, { r: 214, g: 58, b: 46 });
    await expect(decodeImageBuffer(tall, { width: 48 })).rejects.toThrow(/trop haute/);

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>',
    );
    await expect(decodeImageBuffer(svg, { width: 4 })).rejects.toThrow(/Format d'image non pris en charge/);

    await expect(decodeImageBuffer(Buffer.from("pas une image"), { width: 4 })).rejects.toBeInstanceOf(
      ImageProcessingError,
    );
    await expect(
      decodeImageBuffer(await solidPng(4, 4, { r: 0, g: 0, b: 0 }), { width: 0 }),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
});

describe("pipeline complet et aperçu PNG", () => {
  it("convertit une image PNG avec détourage, recadrage et aperçu", async () => {
    const white = await solidPng(40, 30, { r: 255, g: 255, b: 255 });
    const red = await solidPng(20, 14, { r: 214, g: 58, b: 46 });
    const png = await sharp(white).composite([{ input: red, left: 10, top: 8 }]).png().toBuffer();

    const result = await convertImageToCells({
      source: `data:image/png;base64,${png.toString("base64")}`,
      width: 20,
      background: "auto",
      maxColors: 4,
      trim: true,
    });
    expect(result.sourceWidth).toBe(40);
    expect(result.sourceHeight).toBe(30);
    expect(result.sourceFormat).toBe("png");
    expect(result.cells[0]).toHaveLength(10);
    expect(result.cells).toHaveLength(7);
    expect(result.notes.some((note) => note.includes("Fond retiré automatiquement"))).toBe(true);
    expect(result.preview.width).toBe(result.cells[0].length * result.preview.scale);
    expect(result.preview.height).toBe(result.cells.length * result.preview.scale);

    const metadata = await sharp(result.preview.png).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.width).toBe(result.preview.width);
    expect(metadata.height).toBe(result.preview.height);
  });

  it("conserve le fond avec background: keep", async () => {
    const white = await solidPng(16, 8, { r: 255, g: 255, b: 255 });
    const result = await convertImageToCells({
      source: white.toString("base64"),
      width: 8,
      background: "keep",
    });
    expect(result.cells[0]).toHaveLength(8);
    expect(result.cells).toHaveLength(4);
    expect(result.cells.flat().every((code) => code === "01")).toBe(true);
  });

  it("rend un PNG d'aperçu avec l'échelle demandée et refuse une grille vide", async () => {
    const preview = await renderCellsPng(
      [
        ["10", null],
        ["01", "24"],
      ],
      8,
    );
    expect(preview.width).toBe(16);
    expect(preview.height).toBe(16);
    expect(preview.scale).toBe(8);
    const metadata = await sharp(preview.png).metadata();
    expect(metadata.width).toBe(16);
    expect(metadata.height).toBe(16);

    await expect(renderCellsPng([[null, null]], 4)).rejects.toBeInstanceOf(ImageProcessingError);
  });
});
