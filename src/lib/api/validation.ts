import { NextResponse } from "next/server";
import { isCalendarDate, todayCalendarDate } from "@/lib/calendarDates";

export class ApiError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function apiErrorResponse(error: unknown) {
  return NextResponse.json({ error: error instanceof Error ? error.message : "Unexpected error" },
    { status: error instanceof ApiError ? error.status : 500 });
}

export async function readObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try { body = await request.json(); } catch { throw new ApiError("A JSON object is required."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError("A JSON object is required.");
  return body as Record<string, unknown>;
}

export type FieldValue = string | number | null;

// Only flat forms bind fields directly to SQLite. A leading object in a
// positional parameter list would be interpreted as a named parameter map.
export async function readFormFields(request: Request): Promise<Record<string, FieldValue>> {
  const body = await readObject(request);
  const fields: Record<string, FieldValue> = Object.create(null);
  for (const [key, value] of Object.entries(body)) {
    if (value !== null && typeof value !== "string" && typeof value !== "number") {
      throw new ApiError(`${key} must be text, a number, or null.`);
    }
    fields[key] = value;
  }
  return fields;
}

export function positiveId(value: unknown, label = "id"): number {
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+$/.test(String(value))) throw new ApiError(`${label} must be a positive integer.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw new ApiError(`${label} must be a positive integer.`);
  return number;
}

export function nullableDate(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new ApiError(`${label} must be a calendar date in MM/DD/YYYY format.`);
  const date = value.trim();
  if (!date) return null;
  if (!isCalendarDate(date)) throw new ApiError(`${label} must be a valid calendar date in MM/DD/YYYY format.`);
  return date;
}

export function requiredDate(value: unknown, label: string): string {
  const date = nullableDate(value, label);
  if (!date) throw new ApiError(`${label} is required.`);
  return date;
}

export function noteText(value: unknown, required = false): string | null {
  if (value != null && typeof value !== "string") throw new ApiError("notes must be text.");
  const text = typeof value === "string" ? value : null;
  if (required && !text?.replace(/\[\[\/?highlight\]\]/g, "").trim()) throw new ApiError("notes are required.");
  // Preserve highlights and whitespace exactly; validation must not silently edit a note.
  return text;
}

export function completionDate(body: Record<string, unknown>, existing: string | null): string | null {
  const hasDone = Object.prototype.hasOwnProperty.call(body, "done");
  const hasDate = Object.prototype.hasOwnProperty.call(body, "done_at");
  if (hasDone && typeof body.done !== "boolean") throw new ApiError("done must be true or false.");
  const specified = hasDate ? nullableDate(body.done_at, "done_at") : undefined;
  if (hasDone && hasDate && Boolean(specified) !== body.done) throw new ApiError("done and done_at must describe the same completion state.");
  if (hasDate) return specified ?? null;
  if (hasDone) return body.done ? existing || todayCalendarDate() : null;
  return existing;
}
