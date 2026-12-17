import type { DatabaseSync } from "node:sqlite";

/** Keep the callback synchronous so a request cannot yield with a transaction open. */
export function withTransaction<T>(
  db: DatabaseSync,
  mode: "IMMEDIATE" | "DEFERRED",
  operation: () => T
): T {
  db.exec(`BEGIN ${mode}`);
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    // Some SQLite errors already roll back the entire transaction.
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}
