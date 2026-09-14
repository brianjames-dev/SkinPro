/** Calendar dates deliberately stay separate from UTC creation timestamps. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return false;
  const [month, day, year] = value.split("/").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function todayCalendarDate(now = new Date()): string {
  return `${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}/${now.getFullYear()}`;
}

/** Numeric sort key without parsing a date-only value as a UTC timestamp. */
export function calendarDateKey(value: string | null | undefined): number | null {
  if (!isCalendarDate(value)) return null;
  const [month, day, year] = value.split("/").map(Number);
  return year * 10000 + month * 100 + day;
}
