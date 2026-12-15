import { format, isValid, parseISO } from "date-fns";

export const DATE_DISPLAY_FORMAT_OPTIONS = [
  { value: "dd/MM/yyyy", label: "DD/MM/YYYY" },
  { value: "dd-MM-yyyy", label: "DD-MM-YYYY" },
  { value: "MM/dd/yyyy", label: "MM/DD/YYYY" },
  { value: "yyyy-MM-dd", label: "YYYY-MM-DD" },
  { value: "dd MMM yyyy", label: "DD Mon YYYY" },
  { value: "MMM dd, yyyy", label: "Mon DD, YYYY" },
] as const;

export type DateDisplayFormat = (typeof DATE_DISPLAY_FORMAT_OPTIONS)[number]["value"];

export function formatDateForDisplay(value: string | Date | null | undefined, pattern: DateDisplayFormat = "dd/MM/yyyy") {
  if (!value) return "";

  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date || !isValid(date)) {
    return typeof value === "string" ? value : "";
  }

  return format(date, pattern);
}

export function formatDateTimeForDisplay(value: string | Date | null | undefined, pattern: string = "dd/MM/yyyy HH:mm") {
  if (!value) return "";

  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date || !isValid(date)) {
    return typeof value === "string" ? value : "";
  }

  return format(date, pattern);
}

function parseDateValue(value: string | Date | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return value;

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return parseISO(trimmed);
  }

  const maybeDate = new Date(trimmed);
  if (isValid(maybeDate)) {
    return maybeDate;
  }

  return null;
}
