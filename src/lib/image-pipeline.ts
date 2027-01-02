import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { Readable } from "node:stream";
import sharp from "sharp";
import { ImageProcessingError } from "./errors";
import { getGridDimensions, isEmptyCells } from "./grid";
import {
  choosePreviewScale,
  clampPreviewScale,
  convertRgbaToCells,
  renderCellsRgba,
  type ImageFit,
  type RgbaImage,
} from "./image-conversion";
import { canAnalyzePixelGrid, detectPixelGrid, resizeRgbaNearest } from "./pixel-grid";
import { ConcurrencyLimiter, envPositiveInt } from "./security";
import { MAX_GRID_CELLS, MAX_GRID_HEIGHT, MAX_GRID_WIDTH, type Cells } from "./types";

/** Taille maximale d'une image téléchargée ou décodée (10 Mo). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Nombre maximal de redirections HTTP suivies. */
export const MAX_IMAGE_REDIRECTS = 4;
/** Délai maximal pour télécharger une image distante. */
export const IMAGE_FETCH_TIMEOUT_MS = 15_000;
/** Limite de pixels décodés par sharp (protection contre les images démesurées). */
export const MAX_INPUT_PIXELS = 40_000_000;
/** Largeur de grille par défaut pour la conversion d'image. */
export const DEFAULT_CONVERT_WIDTH = 48;

const ALLOWED_FORMATS = new Set(["jpeg", "png", "gif", "webp", "avif", "heif", "tiff"]);

/** Limite les décodages/rendus sharp simultanés (mémoire du conteneur : 1 Go). */
const imageLimiter = new ConcurrencyLimiter(envPositiveInt("ATELIER29_IMAGE_CONCURRENCY", 1));

const BLOCK_LIST = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCK_LIST.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 96],
  ["::1", 128],
  ["100::", 64],
  ["2001::", 32],
  ["2001:10::", 28],
  ["2001:20::", 28],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["fc00::", 7],
  ["fec0::", 10],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCK_LIST.addSubnet(network, prefix, "ipv6");
}

/**
 * Vrai si l'adresse IP est privée, locale, réservée ou de multidiffusion :
 * utilisée pour empêcher un agent de faire télécharger des ressources internes
 * au serveur (SSRF).
 */
function mappedIpv4FromIpv6(address: string): string | null {
  const lower = address.toLowerCase();
  if (!lower.startsWith("::ffff:")) return null;
  const rest = lower.slice("::ffff:".length);
  if (net.isIP(rest) === 4) return rest;
  const groups = rest.split(":");
  if (groups.length !== 2) return null;
  const high = Number.parseInt(groups[0], 16);
  const low = Number.parseInt(groups[1], 16);
  if (!Number.isInteger(high) || !Number.isInteger(low) || high < 0 || high > 0xffff || low < 0 || low > 0xffff) {
    return null;
  }
  return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
}

export function isBlockedAddress(rawAddress: string): boolean {
  const address = rawAddress.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const family = net.isIP(address);
  if (family === 4) return BLOCK_LIST.check(address, "ipv4");
  if (family === 6) {
    // Node's BlockList compare les IPv6 mappées (::ffff:a.b.c.d) au réseau
    // IPv4 : on normalise explicitement pour éviter de bloquer tout IPv4.
    const mapped = mappedIpv4FromIpv6(address);
    if (mapped && net.isIP(mapped) === 4) return BLOCK_LIST.check(mapped, "ipv4");
    return BLOCK_LIST.check(address, "ipv6");
  }
  return true;
}

type SafeLookup = NonNullable<http.RequestOptions["lookup"]>;

const safeLookup: SafeLookup = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, verbatim: true, family: options.family }, (error, addresses) => {
    if (error) {
      callback(error, "");
      return;
    }
    const list = Array.isArray(addresses) ? addresses : [];
    if (list.length === 0) {
      callback(new ImageProcessingError(`Aucune adresse trouvée pour « ${hostname} ».`) as NodeJS.ErrnoException, "");
      return;
    }
    for (const entry of list) {
      if (isBlockedAddress(entry.address)) {
        callback(
          new ImageProcessingError(
            `Adresse refusée pour « ${hostname} » : les adresses privées, locales ou réservées ne sont pas autorisées.`,
          ) as NodeJS.ErrnoException,
          "",
        );
        return;
      }
    }
    if (options.all) {
      callback(null, list);
      return;
    }
    const preferred =
      list.find((entry) =>
        options.family === 4 || options.family === 6 ? entry.family === options.family : true,
      ) ?? list[0];
    callback(null, preferred.address, preferred.family);
  });
};

function validateRemoteUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ImageProcessingError(`URL d'image invalide « ${value} ».`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ImageProcessingError(
      "Seules les URL http:// et https:// sont acceptées pour charger une image distante.",
    );
  }
  if (url.username || url.password) {
    throw new ImageProcessingError("Les URL d'image avec identifiants intégrés ne sont pas acceptées.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (!hostname) throw new ImageProcessingError("URL d'image sans nom d'hôte.");
  if (net.isIP(hostname) && isBlockedAddress(hostname)) {
    throw new ImageProcessingError(
      "Les adresses privées, locales ou réservées ne sont pas autorisées pour charger une image.",
    );
  }
  return url;
}

interface FetchResult {
  redirect?: string;
  buffer?: Buffer;
}

function fetchOnce(url: URL): Promise<FetchResult> {
  return new Promise<FetchResult>((resolve, reject) => {
    let settled = false;
    const finish = (handler: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      handler();
    };
    const fail = (error: unknown) => {
      finish(() => {
        request.destroy();
        reject(
          error instanceof ImageProcessingError
            ? error
            : new ImageProcessingError("Téléchargement de l'image distant impossible."),
        );
      });
    };

    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        lookup: safeLookup,
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8,*/*;q=0.2",
          "User-Agent": "atelier-29-mcp/1.2 (+https://atelier29.julienfroidefond.com)",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = response.headers.location;
          response.resume();
          if (!location) {
            finish(() => reject(new ImageProcessingError("Redirection HTTP sans en-tête Location.")));
            return;
          }
          let next: URL;
          try {
            next = new URL(location, url);
          } catch {
            finish(() => reject(new ImageProcessingError("Redirection HTTP invalide.")));
            return;
          }
          try {
            finish(() => resolve({ redirect: validateRemoteUrl(next.toString()).toString() }));
          } catch (error) {
            finish(() => reject(error));
          }
          return;
        }

        if (status < 200 || status >= 300) {
          response.resume();
          finish(() =>
            reject(
              new ImageProcessingError(
                `Le serveur distant a répondu ${status} en essayant de charger l'image.`,
              ),
            ),
          );
          return;
        }

        const contentType = (response.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
        if (
          contentType &&
          !contentType.startsWith("image/") &&
          contentType !== "application/octet-stream" &&
          contentType !== "binary/octet-stream"
        ) {
          response.resume();
          finish(() =>
            reject(
              new ImageProcessingError(
                `L'URL ne renvoie pas une image (Content-Type « ${contentType} »).`,
              ),
            ),
          );
          return;
        }

        const contentLength = Number(response.headers["content-length"] ?? "");
        if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
          response.resume();
          finish(() =>
            reject(
              new ImageProcessingError(
                `L'image distante dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
              ),
            ),
          );
          return;
        }

        collectBody(response, (error, buffer) => {
          if (error) {
            fail(error);
            return;
          }
          finish(() => resolve({ buffer }));
        });
      },
    );

    const timer = setTimeout(() => {
      fail(new ImageProcessingError("Délai dépassé en essayant de télécharger l'image distante."));
    }, IMAGE_FETCH_TIMEOUT_MS);

    request.on("error", (error) => fail(error));
    request.end();
  });
}

function collectBody(
  stream: Readable,
  callback: (error: ImageProcessingError | null, buffer?: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  let total = 0;
  let done = false;

  const fail = (message: string) => {
    if (done) return;
    done = true;
    stream.resume();
    callback(new ImageProcessingError(message));
  };

  stream.on("data", (chunk: Buffer) => {
    if (done) return;
    total += chunk.length;
    if (total > MAX_IMAGE_BYTES) {
      fail(
        `L'image distante dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
      );
      return;
    }
    chunks.push(chunk);
  });
  stream.on("error", () => {
    if (done) return;
    done = true;
    callback(new ImageProcessingError("Lecture de l'image distante interrompue."));
  });
  stream.on("end", () => {
    if (done) return;
    done = true;
    if (total === 0) {
      callback(new ImageProcessingError("L'image distante est vide."));
      return;
    }
    callback(null, Buffer.concat(chunks, total));
  });
}

async function fetchRemoteImage(value: string): Promise<Buffer> {
  let current = validateRemoteUrl(value).toString();
  for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop++) {
    const result = await fetchOnce(new URL(current));
    if (result.buffer) return result.buffer;
    if (!result.redirect) {
      throw new ImageProcessingError("Téléchargement de l'image distant interrompu.");
    }
    if (hop === MAX_IMAGE_REDIRECTS) {
      throw new ImageProcessingError(
        `Trop de redirections HTTP (limite : ${MAX_IMAGE_REDIRECTS}) pour charger l'image.`,
      );
    }
    current = result.redirect;
  }
  throw new ImageProcessingError("Téléchargement de l'image distant interrompu.");
}

function validateBufferSize(buffer: Buffer, origin: string): Buffer {
  if (buffer.length === 0) {
    throw new ImageProcessingError(`La source d'image (${origin}) est vide.`);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ImageProcessingError(
      `L'image (${origin}) dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
    );
  }
  return buffer;
}

function decodeBase64(value: string): Buffer {
  const compact = value.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!compact) throw new ImageProcessingError("Données base64 vides.");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new ImageProcessingError("Données base64 invalides : des caractères inattendus ont été trouvés.");
  }
  if (compact.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) {
    throw new ImageProcessingError(
      `L'image encodée en base64 dépasse la taille maximale de ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} Mo.`,
    );
  }
  return Buffer.from(compact, "base64");
}

function decodePercentEncoded(value: string): Buffer {
  const bytes: number[] = [];
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === "%" && /^[0-9a-fA-F]{2}$/.test(value.slice(index + 1, index + 3))) {
      bytes.push(parseInt(value.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(value.charCodeAt(index) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function decodeDataUrl(source: string): Buffer {
  const comma = source.indexOf(",");
  if (comma < 0) {
    throw new ImageProcessingError("Data URL invalide : virgule séparatrice manquante.");
  }
  const header = source.slice(5, comma);
  const payload = source.slice(comma + 1);
  const parts = header.split(";").map((part) => part.trim().toLowerCase());
  const mime = parts[0] ?? "";
  if (mime && !mime.startsWith("image/")) {
    throw new ImageProcessingError(
      `La data URL ne contient pas une image (type « ${mime} »).`,
    );
  }
  const isBase64 = parts.slice(1).includes("base64");
  if (isBase64) {
    return validateBufferSize(decodeBase64(payload), "data URL");
  }
  return validateBufferSize(decodePercentEncoded(payload), "data URL");
}

/**
 * Charge une image depuis une URL http(s), une data URL ou une chaîne base64 brute.
 * Les sources distantes sont protégées contre le SSRF (protocoles, adresses
 * privées/locales, redirections, taille et durée bornées).
 */
export async function loadImageSource(source: string): Promise<Buffer> {
  const value = source.trim();
  if (!value) {
    throw new ImageProcessingError(
      "Source d'image manquante : fournissez une URL http(s), une data URL ou une chaîne base64.",
    );
  }
  if (/^https?:\/\//i.test(value)) return fetchRemoteImage(value);
  if (/^data:/i.test(value)) return decodeDataUrl(value);
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    throw new ImageProcessingError(
      "Source d'image non prise en charge : utilisez une URL http(s), une data URL (data:image/...;base64,...) ou du base64 brut.",
    );
  }
  return validateBufferSize(decodeBase64(value), "base64");
}

export interface DecodeImageOptions {
  width?: number;
  height?: number;
  fit?: ImageFit;
}

export interface DecodedImage {
  image: RgbaImage;
  sourceWidth: number;
  sourceHeight: number;
  format: string;
  notes: string[];
}

function assertDimension(value: number | undefined, name: string, max: number, fallback?: number): number {
  const resolved = value ?? fallback;
  if (resolved === undefined) {
    throw new ImageProcessingError(`Dimension « ${name} » manquante.`);
  }
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > max) {
    throw new ImageProcessingError(
      `La ${name} doit être un entier entre 1 et ${max} (reçu : ${value}).`,
    );
  }
  return resolved;
}

/**
 * Décode une image (JPEG, PNG, GIF, WebP, AVIF/HEIF, TIFF) et la redimensionne
 * à la taille de la grille demandée. Si la hauteur est omise, elle est déduite
 * du ratio de l'image (orientation EXIF appliquée).
 */
export async function decodeImageBuffer(
  buffer: Buffer,
  options: DecodeImageOptions = {},
): Promise<DecodedImage> {
  const requestedWidth = assertDimension(options.width, "largeur", MAX_GRID_WIDTH, DEFAULT_CONVERT_WIDTH);
  const requestedHeight =
    options.height === undefined
      ? undefined
      : assertDimension(options.height, "hauteur", MAX_GRID_HEIGHT);
  const fit = options.fit ?? "contain";

  try {
    const pipeline = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
    const metadata = await pipeline.metadata();
    const format = metadata.format ?? "";
    if (!ALLOWED_FORMATS.has(format)) {
      throw new ImageProcessingError(
        `Format d'image non pris en charge « ${format || "inconnu"} » : utilisez JPEG, PNG, GIF, WebP, AVIF ou TIFF.`,
      );
    }
    const rawWidth = metadata.width ?? 0;
    const rawHeight = metadata.height ?? 0;
    if (rawWidth < 1 || rawHeight < 1) {
      throw new ImageProcessingError("Dimensions de l'image source introuvables.");
    }
    const orientation = metadata.orientation ?? 1;
    const swapped = orientation >= 5;
    const sourceWidth = swapped ? rawHeight : rawWidth;
    const sourceHeight = swapped ? rawWidth : rawHeight;

    let targetHeight = requestedHeight;
    if (targetHeight === undefined) {
      targetHeight = Math.max(1, Math.round((sourceHeight / sourceWidth) * requestedWidth));
      if (targetHeight > MAX_GRID_HEIGHT) {
        const suggested = Math.max(
          1,
          Math.floor((MAX_GRID_HEIGHT * sourceWidth) / sourceHeight),
        );
        throw new ImageProcessingError(
          `L'image source (${sourceWidth} × ${sourceHeight}) est trop haute : ${requestedWidth} colonnes donnent ${targetHeight} lignes, au-delà de la limite de ${MAX_GRID_HEIGHT}. Utilisez width ≤ ${suggested} ou précisez width et height.`,
        );
      }
    }
    if (requestedWidth * targetHeight > MAX_GRID_CELLS) {
      throw new ImageProcessingError(
        `La grille demandée dépasse la limite de ${MAX_GRID_CELLS} cellules (${requestedWidth} × ${targetHeight}).`,
      );
    }

    const notes: string[] = [];
    // Un pixel art photographié ou capturé garde son quadrillage : on
    // échantillonne le centre des cases puis on rééchantillonne sans
    // interpolation, sinon un resize classique mélange les lignes de grille
    // et les pixels voisins (halo gris, teintes intermédiaires).
    if (canAnalyzePixelGrid(sourceWidth, sourceHeight)) {
      const raw = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
        .rotate()
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (raw.info.channels === 4) {
        const sourceImage: RgbaImage = {
          width: raw.info.width,
          height: raw.info.height,
          data: new Uint8Array(raw.data.buffer, raw.data.byteOffset, raw.data.byteLength),
        };
        const grid = detectPixelGrid(sourceImage);
        if (grid) {
          notes.push(
            `Grille pixel art détectée (${grid.columns} × ${grid.rows}) : une couleur par case, sans les lignes de quadrillage.`,
          );
          return {
            image: resizeRgbaNearest(grid.image, requestedWidth, targetHeight, fit),
            sourceWidth,
            sourceHeight,
            format,
            notes,
          };
        }
      }
    }

    const { data, info } = await pipeline
      .rotate()
      .resize(requestedWidth, targetHeight, {
        fit,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels !== 4) {
      throw new ImageProcessingError("Impossible d'obtenir une image RGBA depuis le décodeur.");
    }

    return {
      image: {
        width: info.width,
        height: info.height,
        data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      },
      sourceWidth,
      sourceHeight,
      format,
      notes,
    };
  } catch (error) {
    if (error instanceof ImageProcessingError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new ImageProcessingError(
      `Impossible de décoder l'image : ${detail}. Vérifiez qu'il s'agit d'une image JPEG, PNG, GIF, WebP, AVIF ou TIFF valide.`,
    );
  }
}

export interface PreviewResult {
  png: Buffer;
  width: number;
  height: number;
  scale: number;
}

/**
 * Rend une grille de perles en PNG (un carré coloré par perle, cases vides sur
 * fond neutre) pour l'aperçu visuel renvoyé aux agents.
 */
export async function renderCellsPng(cells: Cells, scale?: number): Promise<PreviewResult> {
  const { width, height } = getGridDimensions(cells);
  if (width < 1 || height < 1 || isEmptyCells(cells)) {
    throw new ImageProcessingError("La grille est vide : aucun aperçu à générer.");
  }
  const chosenScale = scale ?? choosePreviewScale(width, height);
  const safeScale = clampPreviewScale(width, height, chosenScale);
  return imageLimiter.run(async () => {
    const rgba = renderCellsRgba(cells, safeScale);
    const png = await sharp(Buffer.from(rgba.data.buffer, rgba.data.byteOffset, rgba.data.byteLength), {
      raw: { width: rgba.width, height: rgba.height, channels: 4 },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { png, width: rgba.width, height: rgba.height, scale: safeScale };
  });
}

export interface ConvertImageOptions {
  width?: number;
  height?: number;
  fit?: ImageFit;
  background?: "keep" | "auto" | string;
  backgroundTolerance?: number;
  maxColors?: number;
  dithering?: boolean;
  trim?: boolean;
}

export interface ConvertImageInput extends ConvertImageOptions {
  source: string;
}

export interface ConvertedImage {
  cells: Cells;
  notes: string[];
  sourceWidth: number;
  sourceHeight: number;
  sourceFormat: string;
}

export interface ConvertImageResult extends ConvertedImage {
  preview: PreviewResult;
}

/**
 * Convertit un tampon d'image déjà téléchargé ou lu (upload, fichier local) :
 * décodage et redimensionnement sharp, conversion en cellules de perles.
 */
export async function convertImageBuffer(
  buffer: Buffer,
  input: ConvertImageOptions = {},
): Promise<ConvertedImage> {
  return imageLimiter.run(async () => {
    const decoded = await decodeImageBuffer(buffer, {
      width: input.width,
      height: input.height,
      fit: input.fit,
    });
    const { cells, notes } = convertRgbaToCells(decoded.image, {
      background: input.background,
      backgroundTolerance: input.backgroundTolerance,
      maxColors: input.maxColors,
      dithering: input.dithering,
      trim: input.trim,
    });
    return {
      cells,
      notes: [...decoded.notes, ...notes],
      sourceWidth: decoded.sourceWidth,
      sourceHeight: decoded.sourceHeight,
      sourceFormat: decoded.format,
    };
  });
}

/**
 * Pipeline complet de conversion d'image MCP : chargement (URL/data URL/base64),
 * décodage et redimensionnement sharp, conversion en cellules de perles, puis
 * rendu de l'aperçu PNG.
 */
export async function convertImageToCells(input: ConvertImageInput): Promise<ConvertImageResult> {
  const buffer = await loadImageSource(input.source);
  const converted = await convertImageBuffer(buffer, input);
  const preview = await renderCellsPng(converted.cells);
  return { ...converted, preview };
}
