import { connection } from "next/server";
import { readPatternPhoto } from "@/lib/comments";
import { apiErrorResponse } from "@/lib/http";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: RouteParams): Promise<Response> {
  await connection();
  try {
    const { id: rawId } = await params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return new Response("Photo introuvable.", { status: 404 });
    }

    const photo = await readPatternPhoto(id);
    if (!photo) {
      return new Response("Photo introuvable.", { status: 404 });
    }

    const body = new Uint8Array(photo.data.byteLength);
    body.set(photo.data);

    return new Response(body, {
      headers: {
        "Content-Type": photo.mimeType,
        "Content-Length": String(photo.data.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
