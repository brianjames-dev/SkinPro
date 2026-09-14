import { isCalendarDate, todayCalendarDate } from "@/lib/calendarDates";

export type NoteKind = "client" | "quick";

export type NoteRecord = {
  id: number;
  kind: NoteKind;
  client_id: number;
  full_name?: string | null;
  primary_phone?: string | null;
  email?: string | null;
  date_seen?: string | null;
  initial_date?: string | null;
  follow_up_date?: string | null;
  notes?: string | null;
  done_at?: string | null;
  created_at?: string | null;
};

export type ClientOption = {
  id: number;
  full_name: string;
  primary_phone?: string | null;
  secondary_phone?: string | null;
  email?: string | null;
};

export const noteKey = (note: NoteRecord) => `${note.kind}-${note.id}`;
export const noteEndpoint = (kind: NoteKind, id?: number) =>
  `/api/${kind === "quick" ? "quick-notes" : "notes"}${id === undefined ? "" : `/${id}`}`;

export function createdDate(value?: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleDateString("en-US");
}

export function calendarDay(value?: string | null): number | null {
  if (!isCalendarDate(value)) return null;
  const [month, day, year] = value.split("/").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime() / 86400000;
}

export function timeline(value?: string | null, now = new Date()) {
  if (!value) return "No follow-up date";
  const due = calendarDay(value);
  if (due === null) return "Invalid date";
  const today = calendarDay(todayCalendarDate(now))!;
  const days = due - today;
  if (days === 0) return "Due today";
  const count = Math.abs(days);
  return `${count} day${count === 1 ? "" : "s"} ${days > 0 ? "remaining" : "overdue"}`;
}
