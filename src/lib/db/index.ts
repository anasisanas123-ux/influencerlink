import "server-only";
import { connect, type DB, type Tx } from "./connect";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __ilDb?: Promise<DB> };

/** Shared connection for the app (survives hot reloads in development). */
export function getDb(): Promise<DB> {
  globalForDb.__ilDb ??= connect();
  return globalForDb.__ilDb;
}

export { schema };
export type { DB, Tx };
