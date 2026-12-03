import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;
/** A database handle or an open transaction — services accept either. */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;

/**
 * Production (Vercel): DATABASE_URL points at Neon Postgres (migrated during the build).
 * Local development: no DATABASE_URL → embedded PGlite stored in ./.pglite,
 * migrated automatically on first use. Nothing to install.
 */
export async function connect(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    return drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as DB;
  }
  const { createPgliteDb } = await import("./pglite");
  return createPgliteDb(process.env.PGLITE_DIR ?? "./.pglite");
}
