import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pgPool: Pool | undefined;
};

function getPool(): Pool {
  if (!globalForDb.pgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    globalForDb.pgPool = new Pool({
      connectionString,
      max: 10,
    });
  }
  return globalForDb.pgPool;
}

export const pool = getPool();
export const db = drizzle(pool, { schema });
export type Database = typeof db;
