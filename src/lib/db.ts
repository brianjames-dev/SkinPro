import Database from "better-sqlite3";
import { loadSkinproPaths } from "./skinproPaths";
import { runMigrations } from "./migrations";

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!db) {
    const paths = loadSkinproPaths();
    const opened = new Database(paths.dbPath, { fileMustExist: true, timeout: 10_000 });
    try {
      opened.pragma("journal_mode = WAL");
      const migration = runMigrations(opened, { dbPath: paths.dbPath, backupsDir: paths.backupsDir });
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
