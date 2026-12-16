import { cache } from "react";
import { pool } from "@/lib/postgres";
import {
  homeCardsSql,
  homePageSql,
  listingSql,
  postSql,
  publishedHome,
  sectionsSql,
} from "@/lib/public-sql";
import {
  githubActivity,
  githubRefreshDue,
  type ContributionDay,
} from "@/lib/github";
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

export type PublicSections = {
  name: string;
  hasAbout: boolean;
  hasEducation: boolean;
  hasStack: boolean;
  hasExperience: boolean;
  hasProjects: boolean;
  hasBlogs: boolean;
};

function homeSections(
  home: HomeData,
  cards: { projects: PostSummary[]; blogs: PostSummary[] },
): PublicSections {
  return {
    name: home.name,
    hasAbout: !!home.about,
    hasEducation: !!home.education.length,
    hasStack: !!home.stack.length,
    hasExperience: !!home.experience.length,
    hasProjects: !!cards.projects.length,
    hasBlogs: !!cards.blogs.length,
  };
}
const noSections = homeSections(emptyHome(), { projects: [], blogs: [] });

export async function publicSections() {
  const { rows } = await pool.query<{ sections: PublicSections }>(sectionsSql);
  return rows[0]?.sections ?? noSections;
}

export async function publicHome() {
  const { rows } = await pool.query<{ data: unknown }>(publishedHome);
  return rows[0] ? homeSchema.parse(rows[0].data) : emptyHome();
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

// Reuse the editor validators for just the fields exposed on cards.
const cardData = z.object({
  title: postSchema.shape.title,
  slug: postSchema.shape.slug,
  summary: postSchema.shape.summary,
  imageId: postSchema.shape.imageId,
  imageAlt: postSchema.shape.imageAlt,
  imagePosition: postSchema.shape.imagePosition,
  progress: postSchema.shape.progress,
  technologies: postSchema.shape.technologies,
});
export type PostSummary = Omit<PublicPost, "data"> & {
  data: z.infer<typeof cardData>;
};
type Taxon = { id: string; name: string; type: string };
type Row = {
  id: string;
  kind: PostKind;
  firstPublishedAt: Date | string;
  lastPublishedAt: Date | string;
  createdAt: Date | string;
  data: unknown;
  taxons: Taxon[];
};

function postInfo(row: Row) {
  const taxons = row.taxons;
  return {
    id: row.id,
    kind: row.kind,
    firstPublishedAt: new Date(row.firstPublishedAt).toISOString(),
    lastPublishedAt: new Date(row.lastPublishedAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    category: taxons.find((t) => t.type === "CATEGORY") ?? null,
    tags: taxons.filter((t) => t.type === "TAG"),
  };
}
function summary(row: Row): PostSummary {
  return { ...postInfo(row), data: cardData.parse(row.data) };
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
function filterSignature(kind: PostKind, f: ListFilters) {
  return JSON.stringify([kind, f.sort, f.category, [...f.tags].sort()]);
}
function parseCursor(kind: PostKind, filters: ListFilters) {
  if (!filters.cursor) return null;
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
  return { date: new Date(cursor.date).toISOString(), id: cursor.id };
}

export async function publicListing(
  kind: PostKind,
  input: ListFilters,
  includeNavigation = true,
) {
  const filters = filterSchema.parse(input);
  const cursor = parseCursor(kind, filters);
  const {
    rows: [row],
  } = await pool.query<{
    total: number;
    items: Row[] | null;
    taxons?: Taxon[];
    sections?: PublicSections | null;
  }>(listingSql(filters.sort === "newest", includeNavigation), [
    kind,
    filters.category || null,
    [...new Set(filters.tags)],
    cursor?.date ?? null,
    cursor?.id ?? null,
    cursor ? 0 : (filters.page - 1) * 12,
  ]);
  const rows = row.items ?? [];
  const items = rows.slice(0, 12).map(summary);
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
  return {
    initial: { items, total: row.total, nextCursor },
    taxons: row.taxons ?? [],
    sections: row.sections ?? noSections,
  };
}

// Infinite scroll only needs the next cards, without header or filter options.
export async function publicList(kind: PostKind, input: ListFilters) {
  return (await publicListing(kind, input, false)).initial;
}

type Neighbor = { id: string; title: string; slug: string };
export type AdjacentPosts = {
  related: PostSummary[];
  previous: Neighbor | null;
  next: Neighbor | null;
};

// Request-local only. Metadata and the article share the same visible revision.
export const publicPost = cache(async (kind: PostKind, slug: string) => {
  const {
    rows: [row],
  } = await pool.query<
    Row & {
      sections: PublicSections | null;
      related: Row[] | null;
      previous: Neighbor | null;
      next: Neighbor | null;
    }
  >(postSql, [kind, slug]);
  if (!row) return null;
  return {
    ...postInfo(row),
    data: postSchema.parse(row.data),
    sections: row.sections ?? noSections,
    adjacent: {
      related: (row.related ?? []).map(summary),
      previous: row.previous,
      next: row.next,
    },
  };
});

type HomeCards = { projects: Row[] | null; blogs: Row[] | null };

function homeSummaries(row?: HomeCards) {
  return {
    projects: (row?.projects ?? []).map(summary),
    blogs: (row?.blogs ?? []).map(summary),
  };
}

// Admin preview substitutes draft home settings but can only link public cards.
export async function homePosts(home: HomeData) {
  const { featuredIds, projectCount, blogCount } = home;
  const { rows } = await pool.query<HomeCards>(
    `SELECT ${homeCardsSql} FROM (SELECT $1::jsonb AS data) h`,
    [{ featuredIds, projectCount, blogCount }],
  );
  return homeSummaries(rows[0]);
}

export const publicHomePage = cache(async () => {
  const {
    rows: [row],
  } = await pool.query<
    HomeCards & {
      data: unknown;
      days: ContributionDay[] | null;
      fetchedAt: Date | null;
      checkedAt: Date | null;
    }
  >(homePageSql);
  const home = row ? homeSchema.parse(row.data) : emptyHome();
  const cards = homeSummaries(row);
  return {
    home,
    ...cards,
    sections: homeSections(home, cards),
    activity: home.github ? githubActivity(row.days, row.fetchedAt) : undefined,
    refreshDue: !!home.github && githubRefreshDue(row.checkedAt),
  };
});
