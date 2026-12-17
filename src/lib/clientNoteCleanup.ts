import type { DatabaseSync } from "node:sqlite";

/** Part of the client-delete transaction, including retired rows that may still
 * have ON DELETE CASCADE references. SQLite's write transaction keeps the
 * temporary trigger change invisible to any concurrent writer. */
export function deleteClientNotesAndReminders(db: DatabaseSync, clientId: number): void {
  if (!db.isTransaction) throw new Error("Client note cleanup requires a database transaction.");
  db.prepare("DELETE FROM client_notes WHERE client_id = ?").run(clientId);
  db.prepare("DELETE FROM quick_notes WHERE client_id = ?").run(clientId);
  for (const table of ["alerts", "maintenance"] as const) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)) continue;
    const triggerName = `skinpro_retired_${table}_delete`;
    const trigger = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?").get(triggerName) as { sql: string } | undefined;
    if (trigger) db.exec(`DROP TRIGGER ${triggerName}`);
    db.prepare(`DELETE FROM ${table} WHERE client_id = ?`).run(clientId);
    if (trigger) db.exec(trigger.sql);
  }
}
