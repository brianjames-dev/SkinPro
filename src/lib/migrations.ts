import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./transaction";
import { isCalendarDate } from "./calendarDates";
import { ensureClientNotesSchema } from "./clientNotesSchema";

export const QUICK_NOTES_MIGRATION = "20260914_quick_notes_v1";
type SourceTable = "alerts" | "maintenance";
type SourceRow = Record<string, string | number | null>;
export type MigrationResult = {
  applied: boolean;
  backupPath?: string;
  counts?: Record<SourceTable, number>;
  issueCount?: number;
};

function tableExists(db: DatabaseSync, name: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function isApplied(db: DatabaseSync): boolean {
  return tableExists(db, "skinpro_migrations") && Boolean(
    db.prepare("SELECT 1 FROM skinpro_migrations WHERE version = ?").get(QUICK_NOTES_MIGRATION)
  );
}

/** A second read-only connection snapshots committed WAL data while our writer
 * holds BEGIN IMMEDIATE. No other writer can change the source between backup
 * and migration, and getDb does not expose its connection until this finishes. */
function createBackup(dbPath: string, backupsDir: string): string {
  fs.mkdirSync(backupsDir, { recursive: true });
  const backupPath = path.join(backupsDir, `skinpro-before-${QUICK_NOTES_MIGRATION}-${randomUUID()}.db`);
  const reader = new DatabaseSync(dbPath, { readOnly: true });
  try {
    reader.prepare("VACUUM INTO ?").run(backupPath);
  } finally {
    reader.close();
  }
  const backup = new DatabaseSync(backupPath, { readOnly: true });
  try {
    if (backup.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") {
      throw new Error("The pre-migration database backup failed its integrity check.");
    }
  } finally {
    backup.close();
  }
  return backupPath;
}

/** Versioned, synchronous startup migration. Retained source tables are frozen
 * after cutover so an older process cannot silently write to the retired lists. */
export function runMigrations(
  db: DatabaseSync,
  options: { dbPath: string; backupsDir: string }
): MigrationResult {
  if (isApplied(db)) return { applied: false };

  return withTransaction(db, "IMMEDIATE", (): MigrationResult => {
    // Another app instance may have completed migration while we waited for its lock.
    if (isApplied(db)) return { applied: false };
    const backupPath = createBackup(options.dbPath, options.backupsDir);
    const sourceRows = new Map<SourceTable, SourceRow[]>();
    for (const table of ["alerts", "maintenance"] as const) {
      if (!tableExists(db, table)) {
        sourceRows.set(table, []);
        continue;
      }
      const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      const required = ["id", "client_id", "notes", table === "alerts" ? "deadline" : "last_talked_date"];
      if (required.some((column) => !columns.some((item) => item.name === column))) {
        throw new Error(`Cannot migrate ${table}: its schema is missing an expected column. The original database is unchanged.`);
      }
      // No JOIN: even an unresolved client relationship must survive the import.
      sourceRows.set(table, db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as SourceRow[]);
    }

    db.exec(`CREATE TABLE IF NOT EXISTS skinpro_migrations (
      version TEXT PRIMARY KEY, applied_at TEXT NOT NULL,
      backup_path TEXT NOT NULL, details_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quick_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER,
      initial_date TEXT,
      follow_up_date TEXT,
      notes TEXT,
      done_at TEXT,
      created_at TEXT,
      source_table TEXT,
      source_id INTEGER,
      source_payload TEXT,
      UNIQUE(source_table, source_id)
    );
    CREATE INDEX IF NOT EXISTS quick_notes_client ON quick_notes(client_id);
    CREATE INDEX IF NOT EXISTS quick_notes_completion ON quick_notes(done_at);
    CREATE TABLE IF NOT EXISTS skinpro_migration_issues (
      migration TEXT NOT NULL, source_table TEXT NOT NULL, source_id INTEGER NOT NULL,
      field TEXT NOT NULL, reason TEXT NOT NULL,
      UNIQUE(migration, source_table, source_id, field, reason)
    )`);
    ensureClientNotesSchema(db);

    const insert = db.prepare(`INSERT INTO quick_notes
      (client_id, initial_date, follow_up_date, notes, done_at, created_at, source_table, source_id, source_payload)
      VALUES (@client_id, @initial_date, @follow_up_date, @notes, NULL, @created_at, @source_table, @source_id, @source_payload)`);
    const issue = db.prepare(`INSERT INTO skinpro_migration_issues
      (migration, source_table, source_id, field, reason) VALUES (?, ?, ?, ?, ?)`);
    const findClient = tableExists(db, "clients")
      ? db.prepare("SELECT 1 FROM clients WHERE id = ?") : null;
    let issueCount = 0;
    const counts: Record<SourceTable, number> = { alerts: 0, maintenance: 0 };

    for (const [table, rows] of sourceRows) {
      for (const row of rows) {
        if (!Number.isSafeInteger(row.id)) throw new Error(`Cannot migrate ${table}: invalid source ID.`);
        const sourceId = row.id as number;
        const mapped = {
          client_id: row.client_id,
          initial_date: table === "maintenance" ? row.last_talked_date : null,
          // Older Maintenance schemas had only the contact date. Keep Follow Up unknown.
          follow_up_date: table === "alerts" ? row.deadline : row.follow_up_date ?? null,
          notes: row.notes,
          created_at: row.created_at ?? null,
          source_table: table,
          source_id: sourceId,
          source_payload: JSON.stringify(row)
        };
        insert.run(mapped);
        const report = (field: string, reason: string) => {
          issue.run(QUICK_NOTES_MIGRATION, table, sourceId, field, reason);
          issueCount++;
        };
        if (!findClient?.get(row.client_id)) report("client_id", "Client reference could not be resolved; record retained.");
        for (const field of ["initial_date", "follow_up_date"] as const) {
          if (mapped[field] != null && mapped[field] !== "" && !isCalendarDate(mapped[field])) {
            report(field, "Invalid calendar date retained without modification.");
          }
        }
        const imported = db.prepare("SELECT * FROM quick_notes WHERE source_table = ? AND source_id = ?").get(table, sourceId) as Record<string, unknown>;
        for (const [field, value] of Object.entries(mapped)) {
          if (imported[field] !== value) throw new Error(`Migration reconciliation failed for ${table}, field ${field}.`);
        }
        if (imported.done_at !== null) throw new Error("Migration must not complete active reminders.");
      }
      const actual = db.prepare("SELECT COUNT(*) AS count FROM quick_notes WHERE source_table = ?").get(table) as { count: number };
      if (actual.count !== rows.length) throw new Error(`Migration row count did not match ${table}.`);
      counts[table] = rows.length;

      if (tableExists(db, table)) {
        for (const action of ["INSERT", "UPDATE", "DELETE"] as const) {
          db.exec(`CREATE TRIGGER IF NOT EXISTS skinpro_retired_${table}_${action.toLowerCase()}
            BEFORE ${action} ON ${table} BEGIN
              SELECT RAISE(ABORT, 'This list was migrated to Quick Notes. Update SkinPro before editing.');
            END`);
        }
      }
    }
    db.prepare("INSERT INTO skinpro_migrations (version, applied_at, backup_path, details_json) VALUES (?, ?, ?, ?)")
      .run(QUICK_NOTES_MIGRATION, new Date().toISOString(), backupPath, JSON.stringify({ counts, issueCount }));
    return { applied: true, backupPath, counts, issueCount };
  });
}
