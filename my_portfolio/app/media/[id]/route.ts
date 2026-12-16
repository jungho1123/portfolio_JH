import { cacheLife } from "next/cache";
import { accessibleMedia, mediaBytes } from "@/lib/media-read";
import { errorResponse, fail } from "@/lib/errors";
import { SVG_MIME } from "@/lib/image-formats";

async function resize(pathname: string, width: number) {
  const [{ default: sharp }, bytes] = await Promise.all([
    import("sharp"),
    mediaBytes(pathname),
  ]);
  const output = await sharp(bytes)
    .rotate()
    .resize({
      width: Math.max(32, Math.min(1600, width)),
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();
  return new Uint8Array(output);
}

// Blob paths are unique and cannot be overwritten. Cache only the bytes of
// standard variants. Access decisions and HTTP responses are never cached.
async function thumbnail(pathname: string, width: number) {
  "use cache";
  cacheLife("hours");
  return resize(pathname, width);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    // A public request needs no auth initialization; only fall back to session for nonpublic files.
    const published = await accessibleMedia(id, false);
    let media = published;
    if (!media && request.headers.has("cookie")) {
      const { currentAdmin } = await import("@/lib/admin");
      if (await currentAdmin()) media = await accessibleMedia(id, true);
    }
    if (!media) fail(404, "파일을 찾을 수 없습니다.");
    const params = new URL(request.url).searchParams;
    const width = Number(params.get("w"));
    const svg = media.mime === SVG_MIME;
    const headers = {
      "Content-Type": media.mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${svg || params.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(media.name)}`,
      ...(svg && {
        "Content-Security-Policy":
          "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox",
      }),
    };
    if (width && !svg && media.mime.startsWith("image/")) {
      const bytes =
        published && [320, 800, 1400].includes(width)
          ? await thumbnail(media.pathname, width)
          : await resize(media.pathname, width);
      return new Response(bytes, {
        headers: { ...headers, "Content-Type": "image/webp" },
      });
    }
    const { get } = await import("@vercel/blob");
    const result = await get(media.pathname, { access: "private" });
    if (!result?.stream) fail(404, "파일을 찾을 수 없습니다.");
    return new Response(result.stream, { headers });
  } catch (e) {
    return errorResponse(e);
  }
}
