import { Pool } from "pg";

// Reuse the pool across server modules and development reloads.
const runtime = globalThis as typeof globalThis & { portfolioPool?: Pool };
export const pool = (runtime.portfolioPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX || 5),
  connectionTimeoutMillis: 10000,
}));
