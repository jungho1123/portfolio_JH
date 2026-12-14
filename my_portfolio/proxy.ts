import { NextResponse, type NextRequest } from "next/server";
import { pool } from "@/lib/postgres";

// Status/address gate before streaming begins. Data loaders still check publication state.
export async function proxy(request: NextRequest) {
  const [, section, slug] = request.nextUrl.pathname.split("/");
  if (!slug) return NextResponse.next();
  const kind = section === "projects" ? "PROJECT" : "BLOG";
  try {
    const { rows } = await pool.query<{ slug: string }>(
      `SELECT r.data->>'slug' AS slug
       FROM "Slug" s
       JOIN "Content" c ON c.id = s."contentId" AND c.kind = s.kind
       JOIN "Revision" r ON r.id = c."publishedId"
       WHERE s.kind = $1 AND s.value = $2 AND s.published
         AND c.state = 'PUBLISHED'`,
      [kind, decodeURIComponent(slug)],
    );
    const current = rows[0]?.slug;
    if (!current) {
      return NextResponse.rewrite(
        new URL("/__portfolio_not_found", request.url),
        {
          status: 404,
          headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
        },
      );
    }
    if (current !== slug)
      return NextResponse.redirect(
        new URL(`/${section}/${current}`, request.url),
        308,
      );
    return NextResponse.next();
  } catch {
    return new NextResponse(
      "페이지를 불러오지 못했습니다. 잠시 후 다시 시도하세요.",
      {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
export const config = { matcher: ["/projects/:slug", "/blog/:slug"] };
