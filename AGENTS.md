# Repository Guidelines

## Project Structure

The Korean-language portfolio, blog, and admin CMS live in `my_portfolio/`. Its Next.js App Router uses `app/(public)/` for visitor pages, `app/admin/` for the CMS, and `app/api/` for API handlers. UI code lives in `components/public/`, `components/admin/`, and `components/ui/`. Shared logic and validation live in `lib/`, and the database schema and migrations are in `prisma/`. The favicon lives in `app/`, and uploaded media lives in private Vercel Blob storage. Follow the [app-specific agent instructions](my_portfolio/AGENTS.md) when working in this directory.

## Build and Development

Run commands from `my_portfolio/` with Node.js 22.19 or later and pnpm 12.16.1. Run `pnpm install`, create `.env.local` from `.env.example` if needed, and use `pnpm db:deploy` to apply migrations to your development database. Keep credentials in local environment variables. See [development and deployment setup](my_portfolio/docs/deployment.md).

- `pnpm dev` starts the development server. Open `/` for the portfolio or `/admin` for the CMS.
- `pnpm lint` runs ESLint, and `pnpm typecheck` generates Next.js types and checks TypeScript.
- `pnpm build` generates Prisma Client and builds the production app. `pnpm start` serves that build.

## Coding Style

Use strict TypeScript, two-space indentation, double quotes, and semicolons. Use kebab-case filenames, PascalCase component names, and `use-*.ts` for hook modules. Give components one inline-typed `props` parameter, access fields as `props.name`, and let React Compiler handle memoization. Use `pnpm exec prettier --check <file>` to check formatting on a touched file.

## Testing

Use `*.test.ts` under `tests/` for unit tests and `tests/integration/` for database integration tests. `pnpm test` runs both with Node’s test runner via `tsx`. Put browser tests in `tests/e2e/*.spec.ts`, install Chromium with `pnpm exec playwright install chromium`, and run `pnpm test:e2e`. Integration and browser tests need Docker for an isolated PostgreSQL 17 database. Cover changed behavior with focused regression cases.

## Commits and Pull Requests

Use Conventional Commits without a scope, such as `fix: preserve listing scroll`. Write a short, specific summary. Include a `BREAKING CHANGE:` footer when applicable. In pull requests, describe what changed and why, list the checks you ran, link related issues when available, and include screenshots for visible UI changes.
