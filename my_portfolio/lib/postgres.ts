import { Pool } from "pg";

// Proxy can check a URL without importing the generated Prisma client.
// Reuse the same pool when Proxy and the app run in the same process.
const runtime = globalThis as typeof globalThis & { portfolioPool?: Pool };
export const pool = (runtime.portfolioPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX || 5),
  connectionTimeoutMillis: 10000,
}));
