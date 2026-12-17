import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./transaction";
import { ApiError, completionDate, noteText, nullableDate, positiveId, requiredDate } from "./api/validation";

export type ClientNote = {
  id: number; client_id: number; date_seen: string; notes: string;
  done_at: string | null; created_at: string; follow_up_date: string | null;
};
const FIELDS = "id, client_id, date_seen, notes, done_at, created_at, follow_up_date";

export function getClientNote(db: DatabaseSync, id: number): ClientNote {
  const note = db.prepare(`SELECT ${FIELDS} FROM client_notes WHERE id = ?`).get(id) as ClientNote | undefined;
  if (!note) throw new ApiError("Note not found.", 404);
  return note;
}

export function listClientNotes(db: DatabaseSync, clientId: number): ClientNote[] {
  return db.prepare(`SELECT ${FIELDS} FROM client_notes WHERE client_id = ? ORDER BY created_at DESC, id DESC`).all(clientId) as ClientNote[];
}

export function createClientNote(db: DatabaseSync, body: Record<string, unknown>): ClientNote {
  const clientId = positiveId(body.client_id, "client_id");
  const dateSeen = requiredDate(body.date_seen, "date_seen");
  const text = noteText(body.notes, true);
  const followUp = nullableDate(body.follow_up_date, "follow_up_date");
  return withTransaction(db, "IMMEDIATE", () => {
    if (!db.prepare("SELECT 1 FROM clients WHERE id = ?").get(clientId)) throw new ApiError("Client not found.", 404);
    const result = db.prepare(`INSERT INTO client_notes (client_id, date_seen, notes, done_at, created_at, follow_up_date)
      VALUES (?, ?, ?, NULL, ?, ?)`).run(clientId, dateSeen, text, new Date().toISOString(), followUp);
    return getClientNote(db, Number(result.lastInsertRowid));
  });
}

export function updateClientNote(db: DatabaseSync, id: number, body: Record<string, unknown>): ClientNote {
  if (!["date_seen", "notes", "follow_up_date", "done_at", "done"].some((key) => key in body)) throw new ApiError("No fields provided to update.");
  return withTransaction(db, "IMMEDIATE", () => {
    const current = getClientNote(db, id);
    const dateSeen = "date_seen" in body ? requiredDate(body.date_seen, "date_seen") : current.date_seen;
    const text = "notes" in body ? noteText(body.notes, true) : current.notes;
    const followUp = "follow_up_date" in body ? nullableDate(body.follow_up_date, "follow_up_date") : current.follow_up_date;
    db.prepare("UPDATE client_notes SET date_seen = ?, notes = ?, follow_up_date = ?, done_at = ? WHERE id = ?")
      .run(dateSeen, text, followUp, completionDate(body, current.done_at), id);
    return getClientNote(db, id);
  });
}

export function deleteClientNote(db: DatabaseSync, id: number): void {
  if (!db.prepare("DELETE FROM client_notes WHERE id = ?").run(id).changes) throw new ApiError("Note not found.", 404);
}
