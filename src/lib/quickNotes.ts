import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./transaction";
import { calendarDateKey } from "./calendarDates";
import { ApiError, completionDate, noteText, nullableDate, positiveId } from "./api/validation";

export type QuickNote = {
  id: number; client_id: number; full_name: string;
  primary_phone: string | null; email: string | null;
  initial_date: string | null; follow_up_date: string | null; notes: string | null;
  done_at: string | null; created_at: string | null;
  source_table: "alerts" | "maintenance" | null; source_id: number | null;
  client_missing: number;
};

const SELECT = `SELECT q.id, q.client_id, COALESCE(c.full_name, 'Unknown client') AS full_name,
  c.primary_phone, c.email, q.initial_date, q.follow_up_date, q.notes, q.done_at,
  q.created_at, q.source_table, q.source_id, (c.id IS NULL) AS client_missing
  FROM quick_notes q LEFT JOIN clients c ON c.id = q.client_id`;

export function getQuickNote(db: DatabaseSync, id: number): QuickNote {
  const row = db.prepare(`${SELECT} WHERE q.id = ?`).get(id) as QuickNote | undefined;
  if (!row) throw new ApiError("Quick Note not found.", 404);
  return row;
}

export function listQuickNotes(db: DatabaseSync, options: { clientId?: number; includeDone?: boolean } = {}): QuickNote[] {
  const conditions = [];
  const values: number[] = [];
  if (options.clientId !== undefined) { conditions.push("q.client_id = ?"); values.push(options.clientId); }
  if (!options.includeDone) conditions.push("q.done_at IS NULL");
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  const rows = db.prepare(`${SELECT}${where}`).all(...values) as QuickNote[];
  return rows.sort((a, b) => {
    if (Boolean(a.done_at) !== Boolean(b.done_at)) return a.done_at ? 1 : -1;
    if (a.done_at && b.done_at) return (calendarDateKey(b.done_at) ?? 0) - (calendarDateKey(a.done_at) ?? 0) || b.id - a.id;
    return (calendarDateKey(a.follow_up_date) ?? Infinity) - (calendarDateKey(b.follow_up_date) ?? Infinity) || b.id - a.id;
  });
}

function requireClient(db: DatabaseSync, clientId: number): void {
  if (!db.prepare("SELECT 1 FROM clients WHERE id = ?").get(clientId)) throw new ApiError("Client not found.", 404);
}

export function createQuickNote(db: DatabaseSync, body: Record<string, unknown>): QuickNote {
  const clientId = positiveId(body.client_id, "client_id");
  const initialDate = nullableDate(body.initial_date, "initial_date");
  const followUpDate = nullableDate(body.follow_up_date, "follow_up_date");
  const text = noteText(body.notes);
  return withTransaction(db, "IMMEDIATE", () => {
    requireClient(db, clientId);
    // Contact details come from the profile; request phone/email never overwrite them.
    const result = db.prepare(`INSERT INTO quick_notes (client_id, initial_date, follow_up_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?)`).run(clientId, initialDate, followUpDate, text, new Date().toISOString());
    return getQuickNote(db, Number(result.lastInsertRowid));
  });
}

export function updateQuickNote(db: DatabaseSync, id: number, body: Record<string, unknown>): QuickNote {
  const allowed = ["client_id", "initial_date", "follow_up_date", "notes", "done", "done_at"];
  if (!allowed.some((key) => Object.prototype.hasOwnProperty.call(body, key))) throw new ApiError("No fields provided to update.");
  return withTransaction(db, "IMMEDIATE", () => {
    const current = getQuickNote(db, id);
    const clientId = "client_id" in body ? positiveId(body.client_id, "client_id") : current.client_id;
    if ("client_id" in body) requireClient(db, clientId);
    const initialDate = "initial_date" in body ? nullableDate(body.initial_date, "initial_date") : current.initial_date;
    const followUpDate = "follow_up_date" in body ? nullableDate(body.follow_up_date, "follow_up_date") : current.follow_up_date;
    const text = "notes" in body ? noteText(body.notes) : current.notes;
    db.prepare(`UPDATE quick_notes SET client_id = ?, initial_date = ?, follow_up_date = ?, notes = ?, done_at = ? WHERE id = ?`)
      .run(clientId, initialDate, followUpDate, text, completionDate(body, current.done_at), id);
    return getQuickNote(db, id);
  });
}

export function deleteQuickNote(db: DatabaseSync, id: number): void {
  if (!db.prepare("DELETE FROM quick_notes WHERE id = ?").run(id).changes) throw new ApiError("Quick Note not found.", 404);
}
