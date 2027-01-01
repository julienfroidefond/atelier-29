"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import NextImage from "next/image";
import { Camera, ImagePlus, Loader2, Send, X } from "lucide-react";
import type { PatternComment } from "@/lib/comments";

interface PatternCreationsProps {
  slug: string;
  initialComments: PatternComment[];
}

interface PhotoPreview {
  file: File;
  previewUrl: string;
}

interface LightboxPhoto {
  url: string;
  alt: string;
}

const MAX_PHOTOS = 4;
const MAX_IMAGE_EDGE = 1600;
const JPEG_QUALITY = 0.82;
const COMMENT_DATE_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Impossible de lire cette image."));
    image.src = url;
  });
}

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Ce fichier n'est pas une image.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (naturalWidth === 0 || naturalHeight === 0) {
      throw new Error("Image vide ou illisible.");
    }

    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l'image.");

    context.fillStyle = "#fbf7ef";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY);
    });
    if (!blob) throw new Error("Impossible de compresser l'image.");

    const baseName = file.name.replace(/\.[^.]+$/, "") || "realisation";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatCommentDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return COMMENT_DATE_FORMATTER.format(date);
}

export function PatternCreations({ slug, initialComments }: PatternCreationsProps) {
  const [comments, setComments] = useState<PatternComment[]>(initialComments);
  const [author, setAuthor] = useState("");
  const [message, setMessage] = useState("");
  const [previews, setPreviews] = useState<PhotoPreview[]>([]);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxPhoto | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewsRef = useRef<PhotoPreview[]>([]);

  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  useEffect(
    () => () => {
      for (const preview of previewsRef.current) URL.revokeObjectURL(preview.previewUrl);
    },
    [],
  );

  useEffect(() => {
    if (!lightbox) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightbox]);

  const handlePhotoSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const selectedFiles = Array.from(input.files ?? []);
    input.value = "";
    if (selectedFiles.length === 0) return;

    setError(null);
    setSuccess(false);
    const remaining = MAX_PHOTOS - previews.length;
    if (remaining <= 0) {
      setError(`Vous pouvez ajouter jusqu'à ${MAX_PHOTOS} photos par commentaire.`);
      return;
    }

    const filesToProcess = selectedFiles.slice(0, remaining);
    if (selectedFiles.length > remaining) {
      setError(`Seules ${remaining} photo(s) supplémentaire(s) ont été ajoutées (${MAX_PHOTOS} maximum).`);
    }

    setProcessingPhotos(true);
    try {
      const added: PhotoPreview[] = [];
      for (const file of filesToProcess) {
        try {
          const compressed = await compressImage(file);
          added.push({ file: compressed, previewUrl: URL.createObjectURL(compressed) });
        } catch {
          setError(`« ${file.name} » n'a pas pu être lue. Essayez une photo JPG, PNG ou WebP.`);
        }
      }
      if (added.length > 0) setPreviews((current) => [...current, ...added]);
    } finally {
      setProcessingPhotos(false);
    }
  };

  const removePreview = (index: number) => {
    const target = previews[index];
    if (!target) return;
    URL.revokeObjectURL(target.previewUrl);
    setPreviews((current) => current.filter((preview) => preview.previewUrl !== target.previewUrl));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || processingPhotos) return;
    setError(null);
    setSuccess(false);

    if (!message.trim() && previews.length === 0) {
      setError("Écrivez un commentaire ou ajoutez au moins une photo.");
      return;
    }

    setSubmitting(true);
    try {
      const body = new FormData();
      body.set("author", author);
      body.set("message", message);
      for (const preview of previews) body.append("photos", preview.file, preview.file.name);

      const response = await fetch(`/api/patterns/${encodeURIComponent(slug)}/comments`, {
        method: "POST",
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        comment?: PatternComment;
        error?: string;
      };
      if (!response.ok || !payload.comment) {
        throw new Error(payload.error || "L'envoi a échoué. Réessayez dans un instant.");
      }

      setComments((current) => [payload.comment as PatternComment, ...current]);
      setAuthor("");
      setMessage("");
      for (const preview of previews) URL.revokeObjectURL(preview.previewUrl);
      setPreviews([]);
      setSuccess(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "L'envoi a échoué.");
    } finally {
      setSubmitting(false);
    }
  };

  const hasComments = comments.length > 0;

  return (
    <div>
      <form onSubmit={handleSubmit} className="panel mt-7 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent"
          >
            <Camera className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-display text-2xl font-semibold leading-tight">
              Partager une réalisation
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              Un mot sur votre version, une photo de vos perles posées, ou les deux.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <div>
            <label htmlFor="comment-author" className="field-label">
              Prénom ou pseudo <span className="normal-case tracking-normal opacity-60">(optionnel)</span>
            </label>
            <input
              id="comment-author"
              name="author"
              type="text"
              value={author}
              onChange={(event) => {
                setAuthor(event.target.value);
                setSuccess(false);
              }}
              maxLength={50}
              placeholder="Camille"
              autoComplete="name"
              className="field mt-2"
            />
          </div>
          <div>
            <label htmlFor="comment-message" className="field-label">
              Commentaire
            </label>
            <textarea
              id="comment-message"
              name="message"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setSuccess(false);
              }}
              maxLength={1000}
              rows={4}
              placeholder="J'ai adoré le poser, les couleurs rendent très bien…"
              className="field mt-2 min-h-[7rem] resize-y"
            />
            <p className="mt-1 text-right font-mono text-[0.6rem] text-ink-faint">
              {message.length}/1000
            </p>
          </div>
        </div>

        <div className="mt-4">
          <input
            ref={fileInputRef}
            id="creation-photos"
            name="photos"
            type="file"
            accept="image/*"
            multiple
            disabled={processingPhotos || previews.length >= MAX_PHOTOS}
            onChange={handlePhotoSelection}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="creation-photos"
              className={`btn btn-outline btn-sm ${
                processingPhotos || previews.length >= MAX_PHOTOS
                  ? "pointer-events-none opacity-50"
                  : "cursor-pointer"
              }`}
            >
              {processingPhotos ? (
                <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus aria-hidden className="h-3.5 w-3.5" />
              )}
              {processingPhotos ? "Préparation…" : "Ajouter des photos"}{" "}
              <span className="opacity-60">({previews.length}/{MAX_PHOTOS})</span>
            </label>
            <span className="text-xs leading-relaxed text-ink-soft">
              JPG, PNG, WebP… redimensionnées automatiquement.
            </span>
          </div>

          {previews.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-3" aria-label="Photos sélectionnées">
              {previews.map((preview, index) => (
                <li
                  key={preview.previewUrl}
                  className="relative h-24 w-24 overflow-hidden rounded-lg border border-line bg-paper-deep"
                >
                  <NextImage
                    src={preview.previewUrl}
                    alt={`Photo sélectionnée ${index + 1}`}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removePreview(index)}
                    aria-label={`Retirer la photo ${index + 1}`}
                    className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-card transition-colors hover:bg-accent"
                  >
                    <X aria-hidden className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-sm leading-relaxed text-accent-deep"
          >
            {error}
          </p>
        ) : null}
        {success ? (
          <p
            role="status"
            className="mt-4 rounded-lg border border-green/30 bg-green/5 px-3 py-2 text-sm leading-relaxed text-green"
          >
            Merci ! Votre réalisation a bien été publiée.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
          <p className="max-w-md text-xs leading-relaxed text-ink-soft">
            Les commentaires et photos sont publics. Merci de rester bienveillant.
          </p>
          <button
            type="submit"
            disabled={submitting || processingPhotos}
            className="btn btn-accent btn-sm"
          >
            {submitting ? (
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send aria-hidden className="h-3.5 w-3.5" />
            )}
            {submitting ? "Envoi…" : "Publier"}
          </button>
        </div>
      </form>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Réalisations partagées</p>
          <h3 className="mt-2 font-display text-2xl font-semibold leading-tight">
            {hasComments ? "Vos versions posées perle à perle" : "À vous de lancer le premier"}
          </h3>
        </div>
        <span className="font-mono text-[0.66rem] uppercase tracking-[0.1em] text-ink-faint">
          {comments.length} {comments.length > 1 ? "réalisations" : "réalisation"}
        </span>
      </div>

      {hasComments ? (
        <ul className="mt-5 grid items-start gap-5 md:grid-cols-2">
          {comments.map((comment) => {
            const displayAuthor = comment.author || "Anonyme";
            const photoCount = comment.photos.length;
            const photoGridClass =
              photoCount === 1
                ? "grid-cols-1"
                : photoCount === 2
                  ? "grid-cols-2"
                  : "grid-cols-2 sm:grid-cols-3";
            return (
              <li key={comment.id} className="panel p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paper-deep font-display text-lg font-semibold text-ink-soft"
                  >
                    {displayAuthor.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p className="break-words font-display text-lg font-semibold leading-tight">
                        {displayAuthor}
                      </p>
                      <time
                        dateTime={comment.createdAt}
                        className="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-ink-faint"
                      >
                        {formatCommentDate(comment.createdAt)}
                      </time>
                    </div>
                    {comment.message ? (
                      <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink-soft">
                        {comment.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                {photoCount > 0 ? (
                  <ul className={`mt-4 grid gap-2 ${photoGridClass}`}>
                    {comment.photos.map((photo, index) => (
                      <li key={photo.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: photo.url,
                              alt: `Réalisation de ${displayAuthor}`,
                            })
                          }
                          aria-label={`Agrandir la photo ${index + 1} de ${displayAuthor}`}
                          className={`group relative block w-full overflow-hidden rounded-lg border border-line bg-paper-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            photoCount === 1 ? "aspect-[4/3]" : "aspect-square"
                          }`}
                        >
                          <NextImage
                            src={photo.url}
                            alt={`Réalisation de ${displayAuthor}`}
                            fill
                            unoptimized
                            sizes="(max-width: 768px) 50vw, 300px"
                            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel mt-5 flex flex-col items-center px-6 py-12 text-center">
          <span
            aria-hidden
            className="flex h-12 w-12 items-center justify-center rounded-full bg-paper-deep text-ink-soft"
          >
            <Camera className="h-5 w-5" />
          </span>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-soft">
            Aucune réalisation partagée pour ce modèle pour l&apos;instant. Ajoutez une photo de
            votre version terminée ou un petit mot pour ouvrir la voie.
          </p>
        </div>
      )}

      {lightbox ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo de réalisation"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/85 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Fermer la photo"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-card text-ink shadow-lg transition-colors hover:bg-accent hover:text-card"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
          <div
            className="relative h-[82vh] w-[92vw] max-w-5xl"
            onClick={(event) => event.stopPropagation()}
          >
            <NextImage
              src={lightbox.url}
              alt={lightbox.alt}
              fill
              unoptimized
              sizes="92vw"
              className="object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
