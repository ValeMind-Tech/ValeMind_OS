import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
};

function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL não configurada no arquivo .env");
  }

  if (!globalForDb.pgPool) {
    const connStr = process.env.DATABASE_URL;
    const isLocalDb =
      connStr.includes("127.0.0.1") ||
      connStr.includes("localhost") ||
      connStr.includes("sslmode=disable");

    globalForDb.pgPool = new Pool({
      connectionString: connStr,
      ssl: isLocalDb ? false : { rejectUnauthorized: true },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
  }

  return globalForDb.pgPool;
}

export const db = drizzle(getPool(), { schema });
export const pool = getPool();
