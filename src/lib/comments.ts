import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getDb } from "./db";
import { AppError, PatternNotFoundError } from "./errors";
import { getPatternBySlug } from "./repository";
import { envPositiveInt, withProcessLock } from "./security";

export const MAX_COMMENT_AUTHOR_LENGTH = 50;
export const MAX_COMMENT_MESSAGE_LENGTH = 1000;
export const MAX_COMMENT_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_PHOTOS_BYTES = 32 * 1024 * 1024;

/** Quotas de stockage de l'hébergement (base + volume uploads), ajustables par env. */
export const DEFAULT_MAX_COMMENTS = 10_000;
export const DEFAULT_MAX_PHOTOS = 5_000;
export const DEFAULT_MAX_UPLOAD_BYTES = 256 * 1024 * 1024;

export interface PatternPhoto {
  id: number;
  url: string;
  mimeType: string;
  size: number;
}

export interface PatternComment {
  id: number;
  patternSlug: string;
  author: string;
  message: string;
  createdAt: string;
  photos: PatternPhoto[];
}

export interface CommentPhotoInput {
  data: Uint8Array;
}

export interface CreateCommentInput {
  author?: string;
  message?: string;
  photos?: CommentPhotoInput[];
}

interface CommentRow {
  id: unknown;
  pattern_slug: unknown;
  author: unknown;
  message: unknown;
  created_at: unknown;
}

interface PhotoRow {
  id: unknown;
  comment_id: unknown;
  mime_type: unknown;
  size: unknown;
}

interface StoredPhotoRow extends PhotoRow {
  filename: unknown;
}

interface ImageType {
  mimeType: string;
  extension: string;
}

/**
 * Dossier de stockage des photos. Par défaut, il vit à côté de la base SQLite
 * (`/app/data/uploads` en production) afin de partager le même volume persistant.
 */
export function resolveUploadDir(): string {
  const configured = process.env.ATELIER29_UPLOAD_DIR?.trim();
  if (configured) return path.resolve(/*turbopackIgnore: true*/ configured);

  const dbPath = process.env.ATELIER29_DB_PATH?.trim();
  if (dbPath && dbPath !== ":memory:") {
    return path.join(path.dirname(path.resolve(/*turbopackIgnore: true*/ dbPath)), "uploads");
  }
  return path.resolve(process.cwd(), "data", "uploads");
}

function matchesBytes(data: Uint8Array, offset: number, expected: number[]): boolean {
  if (data.length < offset + expected.length) return false;
  return expected.every((byte, index) => data[offset + index] === byte);
}

function matchesAscii(data: Uint8Array, offset: number, expected: string): boolean {
  if (data.length < offset + expected.length) return false;
  for (let index = 0; index < expected.length; index++) {
    if (data[offset + index] !== expected.charCodeAt(index)) return false;
  }
  return true;
}

/** Détecte le format à partir des octets d'en-tête, sans faire confiance au MIME client. */
function detectImageType(data: Uint8Array): ImageType | null {
  if (matchesBytes(data, 0, [0xff, 0xd8, 0xff])) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (matchesBytes(data, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (matchesAscii(data, 0, "GIF87a") || matchesAscii(data, 0, "GIF89a")) {
    return { mimeType: "image/gif", extension: "gif" };
  }
  if (matchesAscii(data, 0, "RIFF") && matchesAscii(data, 8, "WEBP")) {
    return { mimeType: "image/webp", extension: "webp" };
  }
  if (matchesAscii(data, 4, "ftypavif") || matchesAscii(data, 4, "ftypavis")) {
    return { mimeType: "image/avif", extension: "avif" };
  }
  return null;
}

function rowToComment(row: CommentRow, photos: PatternPhoto[]): PatternComment {
  return {
    id: Number(row.id),
    patternSlug: String(row.pattern_slug),
    author: String(row.author ?? ""),
    message: String(row.message ?? ""),
    createdAt: String(row.created_at),
    photos,
  };
}

function rowToPhoto(row: PhotoRow): PatternPhoto {
  const id = Number(row.id);
  return {
    id,
    url: `/api/photos/${id}`,
    mimeType: String(row.mime_type),
    size: Number(row.size),
  };
}

export async function listPatternComments(slug: string): Promise<PatternComment[]> {
  const db = await getDb();
  const commentsResult = await db.execute({
    sql: `SELECT id, pattern_slug, author, message, created_at
          FROM pattern_comments
          WHERE pattern_slug = ?
          ORDER BY created_at DESC, id DESC`,
    args: [slug],
  });
  if (commentsResult.rows.length === 0) return [];

  const commentIds = commentsResult.rows.map((row) => Number(row.id));
  const placeholders = commentIds.map(() => "?").join(", ");
  const photosResult = await db.execute({
    sql: `SELECT id, comment_id, mime_type, size
          FROM pattern_photos
          WHERE comment_id IN (${placeholders})
          ORDER BY id ASC`,
    args: commentIds,
  });

  const photosByComment = new Map<number, PatternPhoto[]>();
  for (const row of photosResult.rows as unknown as PhotoRow[]) {
    const commentId = Number(row.comment_id);
    const list = photosByComment.get(commentId) ?? [];
    list.push(rowToPhoto(row));
    photosByComment.set(commentId, list);
  }

  return (commentsResult.rows as unknown as CommentRow[]).map((row) =>
    rowToComment(row, photosByComment.get(Number(row.id)) ?? []),
  );
}

async function enforceStorageQuota(
  db: Awaited<ReturnType<typeof getDb>>,
  newPhotos: number,
  newPhotoBytes: number,
): Promise<void> {
  const maxComments = envPositiveInt("ATELIER29_MAX_COMMENTS", DEFAULT_MAX_COMMENTS);
  const maxPhotos = envPositiveInt("ATELIER29_MAX_PHOTOS", DEFAULT_MAX_PHOTOS);
  const maxUploadBytes = envPositiveInt("ATELIER29_MAX_UPLOAD_BYTES", DEFAULT_MAX_UPLOAD_BYTES);

  const commentsResult = await db.execute("SELECT COUNT(*) AS total FROM pattern_comments");
  if (Number(commentsResult.rows[0]?.total ?? 0) >= maxComments) {
    throw new AppError("La limite de commentaires enregistrés est atteinte. Réessayez plus tard.", 507);
  }

  const photosResult = await db.execute(
    "SELECT COUNT(*) AS total, COALESCE(SUM(size), 0) AS bytes FROM pattern_photos",
  );
  const photosTotal = Number(photosResult.rows[0]?.total ?? 0);
  const photoBytes = Number(photosResult.rows[0]?.bytes ?? 0);
  if (photosTotal + newPhotos > maxPhotos) {
    throw new AppError("La limite de photos enregistrées est atteinte. Réessayez plus tard.", 507);
  }
  if (photoBytes + newPhotoBytes > maxUploadBytes) {
    throw new AppError("L'espace de stockage des photos est saturé. Réessayez plus tard.", 507);
  }
}

export async function createPatternComment(
  slug: string,
  input: CreateCommentInput,
): Promise<PatternComment> {
  const pattern = await getPatternBySlug(slug);
  if (!pattern) throw new PatternNotFoundError(slug);

  const author = (input.author ?? "").replace(/\s+/g, " ").trim();
  const message = (input.message ?? "").trim();
  const photos = input.photos ?? [];

  if (author.length > MAX_COMMENT_AUTHOR_LENGTH) {
    throw new AppError(`Le nom ne doit pas dépasser ${MAX_COMMENT_AUTHOR_LENGTH} caractères.`);
  }
  if (message.length > MAX_COMMENT_MESSAGE_LENGTH) {
    throw new AppError(`Le commentaire ne doit pas dépasser ${MAX_COMMENT_MESSAGE_LENGTH} caractères.`);
  }
  if (!message && photos.length === 0) {
    throw new AppError("Ajoutez un commentaire ou au moins une photo.");
  }
  if (photos.length > MAX_COMMENT_PHOTOS) {
    throw new AppError(`Vous pouvez ajouter jusqu'à ${MAX_COMMENT_PHOTOS} photos par commentaire.`);
  }

  let totalBytes = 0;
  const preparedPhotos = photos.map((photo, index) => {
    const size = photo.data.byteLength;
    if (size === 0) throw new AppError(`La photo ${index + 1} est vide.`);
    if (size > MAX_PHOTO_BYTES) {
      throw new AppError(`La photo ${index + 1} dépasse la taille maximale de 8 Mo.`);
    }
    totalBytes += size;
    if (totalBytes > MAX_TOTAL_PHOTOS_BYTES) {
      throw new AppError("Le total des photos dépasse la taille maximale de 32 Mo.");
    }
    const type = detectImageType(photo.data);
    if (!type) {
      throw new AppError(`La photo ${index + 1} n'est pas une image acceptée (JPG, PNG, WebP, GIF ou AVIF).`);
    }
    const filename = `${randomUUID()}.${type.extension}`;
    return { filename, mimeType: type.mimeType, size, data: photo.data };
  });

  return withProcessLock("comments-storage", async () => {
    const uploadDir = resolveUploadDir();
    const writtenFiles: string[] = [];
    let commentId: number | null = null;

    try {
      const db = await getDb();
      await enforceStorageQuota(db, preparedPhotos.length, totalBytes);

      if (preparedPhotos.length > 0) {
        await fs.mkdir(uploadDir, { recursive: true });
        for (const photo of preparedPhotos) {
          await fs.writeFile(path.join(/*turbopackIgnore: true*/ uploadDir, photo.filename), photo.data, {
            flag: "wx",
          });
          writtenFiles.push(photo.filename);
        }
      }

      const now = new Date().toISOString();
      const commentResult = await db.execute({
        sql: `INSERT INTO pattern_comments (pattern_slug, author, message, created_at)
              VALUES (?, ?, ?, ?)`,
        args: [slug, author, message, now],
      });
      commentId = Number(commentResult.lastInsertRowid);

      const storedPhotos: PatternPhoto[] = [];
      for (const photo of preparedPhotos) {
        const photoResult = await db.execute({
          sql: `INSERT INTO pattern_photos (comment_id, filename, mime_type, size, created_at)
                VALUES (?, ?, ?, ?, ?)`,
          args: [commentId, photo.filename, photo.mimeType, photo.size, now],
        });
        storedPhotos.push({
          id: Number(photoResult.lastInsertRowid),
          url: `/api/photos/${Number(photoResult.lastInsertRowid)}`,
          mimeType: photo.mimeType,
          size: photo.size,
        });
      }

      return { id: commentId, patternSlug: slug, author, message, createdAt: now, photos: storedPhotos };
    } catch (error) {
      if (writtenFiles.length > 0) {
        await Promise.allSettled(
          writtenFiles.map((filename) =>
            fs.rm(path.join(/*turbopackIgnore: true*/ uploadDir, filename), { force: true }),
          ),
        );
      }
      if (commentId !== null) {
        try {
          const db = await getDb();
          await db.execute({ sql: "DELETE FROM pattern_photos WHERE comment_id = ?", args: [commentId] });
          await db.execute({ sql: "DELETE FROM pattern_comments WHERE id = ?", args: [commentId] });
        } catch {
          // Nettoyage best-effort : l'erreur d'origine reste prioritaire.
        }
      }
      throw error;
    }
  });
}

export interface StoredPhoto {
  id: number;
  filename: string;
  mimeType: string;
  size: number;
}

export async function getPatternPhotoRecord(id: number): Promise<StoredPhoto | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT id, comment_id, filename, mime_type, size FROM pattern_photos WHERE id = ? LIMIT 1",
    args: [id],
  });
  const row = result.rows[0] as unknown as StoredPhotoRow | undefined;
  if (!row) return null;
  return {
    id: Number(row.id),
    filename: String(row.filename),
    mimeType: String(row.mime_type),
    size: Number(row.size),
  };
}

export async function readPatternPhoto(
  id: number,
): Promise<{ data: Uint8Array; mimeType: string; size: number } | null> {
  const record = await getPatternPhotoRecord(id);
  if (!record) return null;
  try {
    const data = await fs.readFile(
      path.join(/*turbopackIgnore: true*/ resolveUploadDir(), record.filename),
    );
    return { data: new Uint8Array(data), mimeType: record.mimeType, size: record.size };
  } catch {
    return null;
  }
}

/** Supprime les commentaires, photos et fichiers d'un modèle supprimé. */
export async function deleteCommentsForPattern(slug: string): Promise<void> {
  const db = await getDb();
  const photosResult = await db.execute({
    sql: `SELECT p.filename
          FROM pattern_photos p
          JOIN pattern_comments c ON c.id = p.comment_id
          WHERE c.pattern_slug = ?`,
    args: [slug],
  });

  await db.execute({
    sql: "DELETE FROM pattern_photos WHERE comment_id IN (SELECT id FROM pattern_comments WHERE pattern_slug = ?)",
    args: [slug],
  });
  await db.execute({ sql: "DELETE FROM pattern_comments WHERE pattern_slug = ?", args: [slug] });

  const uploadDir = resolveUploadDir();
  await Promise.allSettled(
    photosResult.rows.map((row) =>
      fs.rm(path.join(/*turbopackIgnore: true*/ uploadDir, String(row.filename)), { force: true }),
    ),
  );
}
