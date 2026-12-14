import { cache } from "react";
import { db } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  emptyHome,
  homeSchema,
  postSchema,
  type HomeData,
  type PostKind,
  type PostData,
} from "@/lib/schemas";
import { fail } from "@/lib/errors";
import { z } from "zod";

// Share a single published snapshot between layout, metadata and page for
// this request only. Header links need existence checks, not every card.
export const publicSections = cache(async () => {
  const [row] = await db.$queryRaw<
    { data: unknown; projects: boolean; blogs: boolean }[]
  >`
    SELECT r.data,
      EXISTS (
        SELECT 1 FROM "Content" p
        WHERE p.kind = 'PROJECT' AND p.state = 'PUBLISHED'
          AND p."publishedId" IS NOT NULL
          AND p.id IN (SELECT jsonb_array_elements_text(r.data->'featuredIds'))
      ) AS projects,
      EXISTS (
        SELECT 1 FROM "Content" b
        WHERE b.kind = 'BLOG' AND b.state = 'PUBLISHED'
          AND b."publishedId" IS NOT NULL
      ) AS blogs
    FROM "Content" c JOIN "Revision" r ON r.id = c."publishedId"
    WHERE c.id = 'home' AND c.state = 'PUBLISHED'
  `;
  const home = row ? homeSchema.parse(row.data) : emptyHome();
  return {
    home,
    hasProjects: home.projectCount > 0 && !!row?.projects,
    hasBlogs: home.blogCount > 0 && !!row?.blogs,
  };
});

export async function publicHome() {
  return (await publicSections()).home;
}

export type PublicPost = {
  id: string;
  kind: PostKind;
  firstPublishedAt: string;
  lastPublishedAt: string;
  createdAt: string;
  data: PostData;
  category: { id: string; name: string } | null;
  tags: { id: string; name: string }[];
};
export type PostSummary = Omit<PublicPost, "data"> & {
  data: Pick<
    PostData,
    | "title"
    | "slug"
    | "summary"
    | "imageId"
    | "imageAlt"
    | "imagePosition"
    | "progress"
    | "technologies"
  >;
};
type Row = {
  id: string;
  kind: PostKind;
  firstPublishedAt: Date;
  lastPublishedAt: Date;
  createdAt: Date;
  data: unknown;
  taxons: { id: string; name: string; type: string }[];
};

// A single round trip reads the visible revision and its current taxonomy.
// Keep long Markdown bodies in PostgreSQL for every card-only query.
function publishedRows(
  kind: PostKind,
  clause: Prisma.Sql,
  view: "summary" | "detail" = "summary",
) {
  const data =
    view === "detail" ? Prisma.sql`r.data` : Prisma.sql`r.data - 'markdown'`;
  return db.$queryRaw<Row[]>`
    SELECT c.id, c.kind, c."firstPublishedAt", c."lastPublishedAt", c."createdAt",
      ${data} AS data,
      ARRAY(
        SELECT jsonb_build_object('id', t.id, 'name', t.name, 'type', t.type)
        FROM "RevisionTaxon" rt JOIN "Taxon" t ON t.id = rt."taxonId"
        WHERE rt."revisionId" = r.id ORDER BY t.id
      ) AS taxons
    FROM "Content" c JOIN "Revision" r ON r.id = c."publishedId"
    WHERE c.kind = ${kind}::"ContentKind" AND c.state = 'PUBLISHED'
    ${clause}
  `;
}

function dto(row: Row): PublicPost {
  const data = postSchema.parse(row.data);
  const taxons = row.taxons;
  return {
    id: row.id,
    kind: row.kind,
    firstPublishedAt: row.firstPublishedAt.toISOString(),
    lastPublishedAt: row.lastPublishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    data,
    category: taxons.find((t) => t.type === "CATEGORY") ?? null,
    tags: taxons.filter((t) => t.type === "TAG"),
  };
}
export function summarize(post: PublicPost): PostSummary {
  const {
    title,
    slug,
    summary,
    imageId,
    imageAlt,
    imagePosition,
    progress,
    technologies,
  } = post.data;
  return {
    ...post,
    data: {
      title,
      slug,
      summary,
      imageId,
      imageAlt,
      imagePosition,
      progress,
      technologies,
    },
  };
}
export const filterSchema = z.object({
  sort: z.enum(["newest", "oldest"]).default("newest"),
  category: z.string().max(100).default(""),
  tags: z.array(z.string().max(100)).max(50).default([]),
  cursor: z.string().max(1000).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type ListFilters = z.infer<typeof filterSchema>;
export function parseFilters(params: URLSearchParams) {
  return filterSchema.parse({
    sort: params.get("sort") ?? "newest",
    category: params.get("category") ?? "",
    tags: params.getAll("tag"),
    cursor: params.get("cursor") ?? undefined,
    page: params.get("page") ?? 1,
  });
}
export function filtersFromRecord(
  record: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(record))
    for (const v of Array.isArray(val) ? val : val ? [val] : [])
      params.append(key, v);
  return parseFilters(params);
}
export async function publicList(kind: PostKind, input: ListFilters) {
  const filters = filterSchema.parse(input);
  const hasTaxon = (id: string, type: string) => Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM "RevisionTaxon" rt JOIN "Taxon" t ON t.id = rt."taxonId"
      WHERE rt."revisionId" = c."publishedId" AND t.id = ${id}
        AND t.type = ${type} AND t.kind = c.kind
    )`;
  const conditions = [
    ...(filters.category ? [hasTaxon(filters.category, "CATEGORY")] : []),
    ...[...new Set(filters.tags)].map((id) => hasTaxon(id, "TAG")),
  ];
  const base = conditions.length ? Prisma.join(conditions, " ") : Prisma.empty;
  let after = Prisma.empty;
  if (filters.cursor) {
    let cursor: { date: string; id: string; signature: string };
    try {
      cursor = JSON.parse(Buffer.from(filters.cursor, "base64url").toString());
    } catch {
      fail(400, "잘못된 추가 조회 기준입니다.");
    }
    if (
      !cursor ||
      typeof cursor.id !== "string" ||
      typeof cursor.date !== "string" ||
      cursor.signature !== filterSignature(kind, filters) ||
      !cursor.id ||
      isNaN(Date.parse(cursor.date))
    )
      fail(400, "목록 조건이 변경되었습니다. 처음부터 다시 조회하세요.");
    const cmp = filters.sort === "newest" ? Prisma.sql`<` : Prisma.sql`>`;
    after = Prisma.sql`AND (c."firstPublishedAt", c.id) ${cmp}
      (${new Date(cursor.date)}::timestamp, ${cursor.id})`;
  }
  const dir = filters.sort === "newest" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const [[{ total }], rows] = await Promise.all([
    db.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM "Content" c
      WHERE c.kind = ${kind}::"ContentKind" AND c.state = 'PUBLISHED'
        AND c."publishedId" IS NOT NULL ${base}
    `,
    publishedRows(
      kind,
      Prisma.sql`
        ${base} ${after}
        ORDER BY c."firstPublishedAt" ${dir}, c.id ${dir}
        LIMIT 13 OFFSET ${filters.cursor ? 0 : (filters.page - 1) * 12}
      `,
    ),
  ]);
  const items = rows.slice(0, 12).map(dto).map(summarize);
  const last = items.at(-1);
  const nextCursor =
    rows.length > 12 && last
      ? Buffer.from(
          JSON.stringify({
            date: last.firstPublishedAt,
            id: last.id,
            signature: filterSignature(kind, filters),
          }),
        ).toString("base64url")
      : null;
  return { items, total, nextCursor };
}
function filterSignature(kind: PostKind, f: ListFilters) {
  return JSON.stringify([kind, f.sort, f.category, [...f.tags].sort()]);
}
export async function publicTaxons(kind: PostKind) {
  return db.taxon.findMany({
    where: {
      kind,
      uses: { some: { revision: { publicOf: { state: "PUBLISHED", kind } } } },
    },
    select: {
      id: true,
      name: true,
      type: true,
      _count: {
        select: {
          uses: {
            where: { revision: { publicOf: { state: "PUBLISHED", kind } } },
          },
        },
      },
    },
    orderBy: { name: "asc" },
  });
}
export const publicPost = cache(async (kind: PostKind, slug: string) => {
  const [row] = await publishedRows(
    kind,
    Prisma.sql`
      AND c.id = (
        SELECT "contentId" FROM "Slug"
        WHERE kind = ${kind}::"ContentKind" AND value = ${slug} AND published
      )
    `,
    "detail",
  );
  return row ? dto(row) : null;
});

export async function relatedPosts(post: PublicPost) {
  const ids = [post.category?.id, ...post.tags.map((t) => t.id)].filter(
    (x): x is string => !!x,
  );
  const anchor = Prisma.sql`(${new Date(post.firstPublishedAt)}::timestamp, ${post.id})`;
  const [related, [previous], [next]] = await Promise.all([
    ids.length
      ? publishedRows(
          post.kind,
          Prisma.sql`
            AND c.id <> ${post.id} AND EXISTS (
              SELECT 1 FROM "RevisionTaxon" rt WHERE rt."revisionId" = r.id
              AND rt."taxonId" IN (${Prisma.join(ids)})
            )
            ORDER BY c."firstPublishedAt" DESC, c.id DESC LIMIT 3
          `,
        )
      : [],
    publishedRows(
      post.kind,
      Prisma.sql`
        AND (c."firstPublishedAt", c.id) < ${anchor}
        ORDER BY c."firstPublishedAt" DESC, c.id DESC LIMIT 1
      `,
    ),
    publishedRows(
      post.kind,
      Prisma.sql`
        AND (c."firstPublishedAt", c.id) > ${anchor}
        ORDER BY c."firstPublishedAt", c.id LIMIT 1
      `,
    ),
  ]);
  return {
    related: related.map(dto).map(summarize),
    previous: previous ? summarize(dto(previous)) : null,
    next: next ? summarize(dto(next)) : null,
  };
}

export async function homePosts(home: HomeData) {
  const [projects, blogs] = await Promise.all([
    home.projectCount && home.featuredIds.length
      ? publishedRows(
          "PROJECT",
          Prisma.sql`AND c.id IN (${Prisma.join(home.featuredIds)})`,
        )
      : [],
    home.blogCount
      ? publishedRows(
          "BLOG",
          Prisma.sql`
            ORDER BY c."firstPublishedAt" DESC, c.id DESC LIMIT ${home.blogCount}
          `,
        )
      : [],
  ]);
  const sorted = home.featuredIds
    .flatMap((id) => {
      const row = projects.find((p) => p.id === id);
      return row ? [summarize(dto(row))] : [];
    })
    .slice(0, home.projectCount);
  return { projects: sorted, blogs: blogs.map(dto).map(summarize) };
}
