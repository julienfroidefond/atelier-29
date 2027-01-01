import { describe, expect, it } from "vitest";
import {
  createPatternComment,
  deleteCommentsForPattern,
  listPatternComments,
  readPatternPhoto,
} from "../comments";
import { PatternNotFoundError } from "../errors";
import { deletePatternBySlug } from "../pattern-service";
import { createPattern } from "../repository";

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe("commentaires et photos des réalisations", () => {
  it("crée un commentaire avec photos et le relit", async () => {
    const before = await listPatternComments("champignon-a-pois-rouges");
    const comment = await createPatternComment("champignon-a-pois-rouges", {
      author: "  Camille   L. ",
      message: "Très joli rendu !",
      photos: [{ data: PNG_BYTES }, { data: PNG_BYTES }],
    });

    expect(comment.author).toBe("Camille L.");
    expect(comment.message).toBe("Très joli rendu !");
    expect(comment.photos).toHaveLength(2);
    expect(comment.photos[0]?.url).toBe(`/api/photos/${comment.photos[0]?.id}`);
    expect(comment.photos[0]?.mimeType).toBe("image/png");

    const after = await listPatternComments("champignon-a-pois-rouges");
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]?.id).toBe(comment.id);

    const photo = await readPatternPhoto(comment.photos[0]!.id);
    expect(photo?.mimeType).toBe("image/png");
    expect(Array.from(photo?.data ?? [])).toEqual(Array.from(PNG_BYTES));
  });

  it("accepte un commentaire sans photo et des photos sans texte", async () => {
    const textOnly = await createPatternComment("renard-curieux", { message: "Super !" });
    expect(textOnly.photos).toHaveLength(0);

    const photosOnly = await createPatternComment("renard-curieux", {
      photos: [{ data: PNG_BYTES }],
    });
    expect(photosOnly.author).toBe("");
    expect(photosOnly.message).toBe("");
    expect(photosOnly.photos).toHaveLength(1);
  });

  it("refuse les envois invalides", async () => {
    await expect(createPatternComment("renard-curieux", {})).rejects.toThrow(
      "Ajoutez un commentaire ou au moins une photo.",
    );
    await expect(
      createPatternComment("renard-curieux", { message: "x".repeat(1001) }),
    ).rejects.toThrow("1000 caractères");
    await expect(
      createPatternComment("renard-curieux", { author: "x".repeat(51), message: "ok" }),
    ).rejects.toThrow("50 caractères");
    await expect(
      createPatternComment("renard-curieux", {
        photos: [{ data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) }],
      }),
    ).rejects.toThrow("image acceptée");
    await expect(
      createPatternComment("renard-curieux", {
        photos: Array.from({ length: 5 }, () => ({ data: PNG_BYTES })),
      }),
    ).rejects.toThrow("jusqu'à 4 photos");
  });

  it("refuse un modèle inconnu", async () => {
    await expect(
      createPatternComment("modele-inexistant", { message: "Bonjour" }),
    ).rejects.toBeInstanceOf(PatternNotFoundError);
  });

  it("nettoie commentaires et fichiers quand le modèle est supprimé", async () => {
    const pattern = await createPattern({
      name: "Modèle temporaire commentaires",
      description: "",
      tags: [],
      cells: [["01"]],
    });
    const comment = await createPatternComment(pattern.slug, {
      message: "À supprimer",
      photos: [{ data: PNG_BYTES }],
    });
    const photoId = comment.photos[0]!.id;
    expect(await readPatternPhoto(photoId)).not.toBeNull();

    await deletePatternBySlug(pattern.slug);
    expect(await listPatternComments(pattern.slug)).toHaveLength(0);
    expect(await readPatternPhoto(photoId)).toBeNull();

    await deleteCommentsForPattern(pattern.slug);
  });
});
