import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { loadSkinproPaths } from "./skinproPaths";
import { runMigrations } from "./migrations";

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) {
    const paths = loadSkinproPaths();
    const dbPath = resolve(paths.dbPath);
    // Keep a Windows UNC server name in the filename. SQLite rejects remote URI hosts.
    const uri = dbPath.startsWith("\\\\") ? `file:${encodeURIComponent(dbPath)}` : pathToFileURL(dbPath).href;
    // SQLite's mode=rw refuses to create an empty database if the configured file is missing.
    const opened = new DatabaseSync(`${uri}?mode=rw`, { timeout: 10_000 });
    try {
      opened.exec("PRAGMA journal_mode = WAL");
      const migration = runMigrations(opened, { dbPath, backupsDir: paths.backupsDir });
      if (migration.applied && migration.issueCount) {
        console.warn(`[data migration] ${migration.issueCount} historical data issues were retained for review in skinpro_migration_issues.`);
      }
      db = opened;
    } catch (error) {
      opened.close();
      throw error;
    }
  }
  return db;
}
