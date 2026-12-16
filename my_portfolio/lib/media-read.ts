import { fail } from "@/lib/errors";
import { IMAGE_LIMIT, PDF_LIMIT } from "@/lib/image-formats";
import { pool } from "@/lib/postgres";

// Both foreign keys point to the revision, so no revision body needs to be read.
// Recheck access even when a resized copy already exists in the server cache.
export async function accessibleMedia(id: string, admin: boolean) {
  const { rows } = await pool.query<{
    pathname: string;
    name: string;
    mime: string;
  }>(
    `SELECT m.pathname, m.name, m.mime
     FROM "Media" m
     WHERE m.id = $1 AND m.status = 'READY'
       AND ($2::boolean OR EXISTS (
         SELECT 1 FROM "MediaUse" u
         JOIN "Content" c ON c."publishedId" = u."revisionId"
         WHERE u."mediaId" = m.id AND c.state = 'PUBLISHED'
       ))`,
    [id, admin],
  );
  return rows[0] ?? null;
}

export async function mediaBytes(pathname: string) {
  const { get } = await import("@vercel/blob");
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result || !result.stream) fail(404, "파일을 찾을 수 없습니다.");
  const reader = result.stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > Math.max(PDF_LIMIT, IMAGE_LIMIT))
        fail(400, "파일 크기 제한을 초과했습니다.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}
