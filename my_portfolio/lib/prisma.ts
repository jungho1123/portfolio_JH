import { pool } from "@/lib/postgres";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const globalDb = globalThis as unknown as { portfolioDb?: PrismaClient };
export const db =
  globalDb.portfolioDb ??
  new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: true }),
  });
if (process.env.NODE_ENV !== "production") globalDb.portfolioDb = db;
