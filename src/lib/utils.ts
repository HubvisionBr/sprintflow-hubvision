import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Parses a date value avoiding timezone shifts (D-1 bug).
 * "YYYY-MM-DD" strings are treated as local dates instead of UTC midnight.
 */
export function parseLocalDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a past date as a human-readable relative duration in Portuguese.
 * Examples: "há 1 dia e 2 horas", "há 3 horas e 25 minutos", "há menos de 1 minuto".
 */
export function formatRelativeTime(value: string | Date | null | undefined): string {
  const date = value instanceof Date ? value : new Date(value ?? "");
  if (!value || isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 0) return "agora";
  if (diffMs < 60_000) return "há menos de 1 minuto";

  const seconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const months = Math.floor(days / 30);
  const years = Math.floor(days / 365);

  const parts: string[] = [];

  if (years > 0) parts.push(`${years} ${years === 1 ? "ano" : "anos"}`);
  const remainingMonths = months % 12;
  if (remainingMonths > 0) parts.push(`${remainingMonths} ${remainingMonths === 1 ? "mês" : "meses"}`);

  if (parts.length >= 2) return `há ${parts.join(" e ")}`;

  const remainingDays = days % 30;
  if (remainingDays > 0) parts.push(`${remainingDays} ${remainingDays === 1 ? "dia" : "dias"}`);

  if (parts.length >= 2) return `há ${parts.join(" e ")}`;

  const remainingHours = hours % 24;
  if (remainingHours > 0) parts.push(`${remainingHours} ${remainingHours === 1 ? "hora" : "horas"}`);

  if (parts.length >= 2) return `há ${parts.join(" e ")}`;

  const remainingMinutes = minutes % 60;
  if (remainingMinutes > 0) parts.push(`${remainingMinutes} ${remainingMinutes === 1 ? "minuto" : "minutos"}`);

  if (parts.length === 0) return "há menos de 1 minuto";
  return `há ${parts.join(" e ")}`;
}
