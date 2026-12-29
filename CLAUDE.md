# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md
@my_portfolio/AGENTS.md

The two imported files hold the project layout, everyday commands, code style, commit rules, and React/client lifecycle rules. This file adds what they leave out. All paths below are relative to `my_portfolio/` unless noted.

## Running part of the test suite

```bash
pnpm exec tsx --test tests/editor-state.test.ts
pnpm exec tsx --test --test-name-pattern="taxonomy merge" tests/integration/content.test.ts
pnpm test:e2e tests/e2e/listing-integrity.spec.ts -g "fresh listing"
```

- `tests/*.test.ts` runs without Docker. Integration and browser tests each start their own `postgres:17` container on fixed ports (55439 for integration; 55440 plus the app on 3100 for browser tests), so don't run two of the same kind at once.
- The test database is built by running the checked-in `prisma/migrations/*/migration.sql` files. A `schema.prisma` change without a migration won't exist there. Create one with `pnpm exec prisma migrate dev --name <name>`, and never edit an existing migration.
- `migrate dev` changes a real database, not the test one: the one in `DATABASE_URL_UNPOOLED`, or in `DATABASE_URL` if that is empty. Confirm that it is a development database first. Afterwards run `pnpm db:generate`, because neither `migrate dev` nor the test, typecheck, and dev commands regenerate Prisma Client. Deploying the app doesn't apply migrations either, so production needs a separate `pnpm db:deploy`.
- `scripts/test-server.mts` seeds the browser-test content and sessions, then runs `next dev`. Specs sign in by setting a signed cookie for a seeded session; the app itself has no auth bypass or demo mode.
- `tests/e2e/refactor-visual.spec.ts` skips itself unless `REFACTOR_VISUAL_PHASE` is `before` or `after`.

## Architecture

### Content, revisions, and publishing

HOME, BLOG, and PROJECT all use the same `Content` row, which points to at most two `Revision` rows: the current draft and the current public copy. Each `Revision.data` is a JSONB document. The home page is the single row with id `home`. Two different things are called "revision": the `Revision` table holds snapshots, while `Content.revision` is an optimistic lock counter.

- Every change to existing content in `lib/content.ts` runs in `serial()` (a Serializable transaction) and calls `lockContent()` with the revision the client last saw. A stale value returns 409 `CONFLICT`. Taxonomy changes in `lib/taxonomy.ts` rewrite affected drafts and public copies directly and bump the same counter.
- Publishing copies the draft into a new `Revision`, moves the public pointer, and deletes the old public copy. Saving a draft never changes public output. Making content private or trashing it changes only `state` and keeps `publishedId`, so a public query must also require `state = 'PUBLISHED'`.
- Any mutation that affects public pages inserts a `CacheJob` in the same transaction, and its route then calls `flushPublicCache()`. If only the flush fails, the content route returns 503 `CACHE_PENDING` with the committed result. The client must treat that as success and retry the cache, not the mutation.
- Project technologies are copied from the _published_ home Stack, so a new technology must be published on the home page before a project can use it.

`lib/schemas.ts` is the contract for the JSONB documents. When changing a document's shape:

- Give every new field a default. Stored documents are parsed again on every read, and `emptyHome()` and `emptyPost()` parse a nearly empty object. A required top-level field therefore breaks the public pages (home) or creating a post, even if existing rows were migrated. Migrate those rows as well when the default is wrong for them.
- Renaming or removing a field, or tightening its validation, needs a data migration of both drafts and public copies. Zod drops unknown keys and the next save writes the result back, so a default alone loses the old value.
- Add a new top-level media ID field to the key list in `mediaIds()`. The list sees only top-level strings, so IDs inside objects or arrays need their own code there, and a new Markdown field must be added to the text it scans. The result becomes the `MediaUse` rows that make a file publicly readable and protect it from deletion. Check the page while signed out, because an administrator can read every file.
- Check `lib/public-sql.ts`, which reads some JSON keys by name, and `cardData` in `lib/public-data.ts`, which picks the fields shown on cards. SQL reads the stored JSON without Zod defaults, so repeat a field's default there with `COALESCE` and change both together.

### Two database paths

Admin code, the sitemap, and share images use Prisma (`lib/prisma.ts`). Public pages use hand-written SQL in `lib/public-sql.ts`, run through `lib/public-data.ts`. Both share the `pg` pool in `lib/postgres.ts`. The home, list, and detail pages each load everything they need, header sections included, in **one SQL query**, so extend that query rather than adding another. Metadata and page body share the result through React `cache()`.

### Public page constraints

These look like oversights but are deliberate. `handoff.md` (repository root) and `docs/architecture.md` give the reasons.

- Detail pages must return real 404 and 308 statuses. That depends on `htmlLimitedBots: /.*/` in `next.config.ts`, the User-Agent fallback in `proxy.ts`, and having no `loading.tsx` or `Suspense` above the detail routes or inside the page before `publicPost()` resolves.
- `export const instant = false` on public pages is permanent. Without it the build fails and suggests `Suspense` or `"use cache"`. Use neither to replace it: `Suspense` turns the detail pages' 404 and 308 responses into 200, and `"use cache"` would skip the publication check below.
- Public `Link`s set `prefetch={false}`, because prefetching runs database queries before a click.
- Publication status is checked on every request. The only `"use cache"` functions are the rendered article body and the standard image widths, and both run after that check. Admin previews skip the body cache, and `/media/[id]` responses stay `private, no-store`.
- Show `/media/[id]` images with a plain `<img>`, not `next/image`. Its shared optimizer cache could keep serving an image after the content is made private.

### Admin access

Authorization compares the signed-in GitHub account's numeric ID with `ADMIN_GITHUB_ID` (`lib/auth-policy.ts`). `User.role` is a leftover column and grants nothing. API handlers call `requireAdmin()`; mutations must pass it the `request`, which turns on the Origin check. Pages call `currentAdmin()` and redirect.

API handlers signal expected failures with `fail(status, message, code)` and wrap everything in `errorResponse()` (`lib/errors.ts`). Messages are shown to users as is, so write them in Korean.

### Editor

`components/admin/editor.tsx` only assembles UI. `use-content-editor.ts` owns autosave, publishing, and reconciliation with the server. All state changes go through the pure reducer in `lib/editor-state.ts`, which `tests/editor-state.test.ts` covers without a browser. `use-editor-recovery.ts` and `lib/recovery.ts` keep unsaved input in IndexedDB.

`components/public/markdown.tsx` renders both the editor preview and public articles, so changes there affect both. Mermaid diagrams are enabled only for BLOG and are validated in the browser before publishing.

### Media

Uploads go straight from the browser to a private Blob store: register a `PENDING` row, upload, then validate the stored bytes to mark it `READY`. Visitors can read a file only while a currently published revision references it (`accessibleMedia()` in `lib/media-read.ts`). Keep that public read path free of the upload, auth, and image-processing imports in `lib/media.ts`.

## Further reading

- `docs/data-model.md`, `docs/deployment.md`, and `docs/operations.md` cover the models, environment and OAuth setup, and CMS behavior. `Requirements.md` is the product spec.
- `docs/refactoring.md` and `docs/verification.md` are dated reports from November 2026. Some files they mention no longer exist.
