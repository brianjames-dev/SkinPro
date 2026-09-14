import type Database from "better-sqlite3";

export function ensureClientNotesSchema(db: Database.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS client_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    date_seen TEXT NOT NULL,
    notes TEXT NOT NULL,
    done_at TEXT,
    created_at TEXT NOT NULL,
    follow_up_date TEXT
  )`);
  const columns = db.prepare("PRAGMA table_info(client_notes)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "follow_up_date")) {
    db.exec("ALTER TABLE client_notes ADD COLUMN follow_up_date TEXT");
  }
}
