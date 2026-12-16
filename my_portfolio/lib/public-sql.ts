// Only fixed SQL fragments and sort operators are interpolated. All request
// values use pg parameters. Each document is read in one PostgreSQL snapshot.
export const publishedHome = `
  SELECT r.data FROM "Content" c JOIN "Revision" r ON r.id = c."publishedId"
  WHERE c.id = 'home' AND c.state = 'PUBLISHED'
`;

// Lists and articles only need the visible section flags, not the profile,
// timeline and Markdown. Home itself derives these from the cards it renders.
export const sectionsSql = `
  SELECT json_build_object(
    'name', COALESCE(h.data->>'name', ''),
    'hasAbout', COALESCE(h.data->>'about', '') <> '',
    'hasEducation', COALESCE(jsonb_array_length(h.data->'education'), 0) > 0,
    'hasExperience', COALESCE(jsonb_array_length(h.data->'experience'), 0) > 0,
    'hasStack', COALESCE(jsonb_array_length(h.data->'stack'), 0) > 0,
    'hasProjects', COALESCE((h.data->>'projectCount')::int, 3) > 0 AND EXISTS (
      SELECT 1 FROM "Content" p
      WHERE p.kind = 'PROJECT' AND p.state = 'PUBLISHED'
        AND p."publishedId" IS NOT NULL
        AND p.id IN (SELECT jsonb_array_elements_text(h.data->'featuredIds'))
    ),
    'hasBlogs', COALESCE((h.data->>'blogCount')::int, 3) > 0 AND EXISTS (
      SELECT 1 FROM "Content" b
      WHERE b.kind = 'BLOG' AND b.state = 'PUBLISHED' AND b."publishedId" IS NOT NULL
    )
  ) AS sections FROM (${publishedHome}) h
`;

// Prisma stores UTC timestamps without a zone. Include the zone before JSON
// serialization so neither the database nor the Node process timezone matters.
function postFields(content: "c" | "article") {
  return `
    ${content}.id, ${content}.kind,
    ${content}."firstPublishedAt" AT TIME ZONE 'UTC' AS "firstPublishedAt",
    ${content}."lastPublishedAt" AT TIME ZONE 'UTC' AS "lastPublishedAt",
    ${content}."createdAt" AT TIME ZONE 'UTC' AS "createdAt",
    ARRAY(
      SELECT json_build_object('id', t.id, 'name', t.name, 'type', t.type)
      FROM "RevisionTaxon" rt JOIN "Taxon" t ON t.id = rt."taxonId"
      WHERE rt."revisionId" = r.id ORDER BY t.id
    ) AS taxons
  `;
}

const publishedCards = `
  SELECT ${postFields("c")}, r.data - 'markdown' AS data
  FROM "Content" c JOIN "Revision" r ON r.id = c."publishedId"
  WHERE c.state = 'PUBLISHED'
`;

function cards(clause: string) {
  return `(SELECT json_agg(card) FROM (${publishedCards} ${clause}) card)`;
}

export const homeCardsSql = `
  (SELECT json_agg(card) FROM (
    SELECT ${postFields("c")}, r.data - 'markdown' AS data
    FROM jsonb_array_elements_text(h.data->'featuredIds') WITH ORDINALITY AS f(id, position)
    JOIN "Content" c ON c.id = f.id
    JOIN "Revision" r ON r.id = c."publishedId"
    WHERE c.state = 'PUBLISHED' AND c.kind = 'PROJECT'
    ORDER BY f.position LIMIT COALESCE((h.data->>'projectCount')::int, 3)
  ) card) AS projects,
  ${cards(`
    AND c.kind = 'BLOG'
    ORDER BY c."firstPublishedAt" DESC, c.id DESC
    LIMIT COALESCE((h.data->>'blogCount')::int, 3)
  `)} AS blogs
`;

export const homePageSql = `
  SELECT h.data, ${homeCardsSql}, g.data AS days,
    g."fetchedAt" AT TIME ZONE 'UTC' AS "fetchedAt",
    g."checkedAt" AT TIME ZONE 'UTC' AS "checkedAt"
  FROM (${publishedHome}) h
  LEFT JOIN "GithubCache" g ON g.username = h.data->>'github'
`;

function neighbor(direction: "previous" | "next") {
  const [op, order] = direction === "previous" ? ["<", "DESC"] : [">", "ASC"];
  return `(
    SELECT json_build_object('id', c.id, 'slug', r.data->>'slug', 'title', r.data->>'title')
    FROM "Content" c JOIN "Revision" r ON r.id = c."publishedId"
    WHERE c.kind = article.kind AND c.state = 'PUBLISHED'
      AND (c."firstPublishedAt", c.id) ${op} (article."firstPublishedAt", article.id)
    ORDER BY c."firstPublishedAt" ${order}, c.id ${order} LIMIT 1
  )`;
}

export const postSql = `
  SELECT ${postFields("article")}, r.data, (${sectionsSql}) AS sections,
    ${neighbor("previous")} AS previous,
    ${neighbor("next")} AS next,
    ${cards(`
      AND c.kind = article.kind AND c.id <> article.id
      AND EXISTS (
        SELECT 1 FROM "RevisionTaxon" mine
        JOIN "RevisionTaxon" other ON other."taxonId" = mine."taxonId"
        WHERE mine."revisionId" = article."publishedId" AND other."revisionId" = r.id
      )
      ORDER BY c."firstPublishedAt" DESC, c.id DESC LIMIT 3
    `)} AS related
  FROM "Slug" s
  JOIN "Content" article ON article.id = s."contentId" AND article.kind = s.kind
  JOIN "Revision" r ON r.id = article."publishedId"
  WHERE s.kind = $1 AND s.value = $2 AND s.published AND article.state = 'PUBLISHED'
`;

const listingExtras = `
  (${sectionsSql}) AS sections,
  ARRAY(
    SELECT json_build_object('id', t.id, 'name', t.name, 'type', t.type)
    FROM "Taxon" t WHERE t.kind = $1 AND EXISTS (
      SELECT 1 FROM "RevisionTaxon" rt JOIN "Content" c ON c."publishedId" = rt."revisionId"
      WHERE rt."taxonId" = t.id AND c.kind = t.kind AND c.state = 'PUBLISHED'
    ) ORDER BY t.name
  ) AS taxons
`;

// $1 kind, $2 category or null, $3 unique tags. A revision can use a taxon
// only once, so matching every requested tag is a single bounded count.
const matches = `
  AND c.kind = $1
  AND ($2::text IS NULL OR EXISTS (
    SELECT 1 FROM "RevisionTaxon" rt JOIN "Taxon" t ON t.id = rt."taxonId"
    WHERE rt."revisionId" = c."publishedId" AND t.kind = c.kind
      AND t.type = 'CATEGORY' AND t.id = $2
  ))
  AND (cardinality($3::text[]) = 0 OR (
    SELECT count(*) FROM "RevisionTaxon" rt JOIN "Taxon" t ON t.id = rt."taxonId"
    WHERE rt."revisionId" = c."publishedId" AND t.kind = c.kind
      AND t.type = 'TAG' AND t.id = ANY($3)
  ) = cardinality($3))
`;

export function listingSql(newest: boolean, includeNavigation: boolean) {
  const order = newest ? "DESC" : "ASC";
  // Keep the total independent of cursor and offset, including empty pages.
  return `
    SELECT (SELECT count(*)::int FROM "Content" c
      WHERE c.state = 'PUBLISHED' AND c."publishedId" IS NOT NULL ${matches}
    ) AS total,
    ${cards(`
      ${matches}
      AND ($4::timestamp IS NULL OR
        (c."firstPublishedAt", c.id) ${newest ? "<" : ">"} ($4, $5))
      ORDER BY c."firstPublishedAt" ${order}, c.id ${order}
      LIMIT 13 OFFSET $6
    `)} AS items
    ${includeNavigation ? `, ${listingExtras}` : ""}
  `;
}
