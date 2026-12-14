import { isRetiredAccount } from "@/lib/accounts";

/** Mínimo de caracteres da senha (mesmo limite do Supabase Auth). */
export const MIN_PASSWORD_LENGTH = 6;

export function normalizeEmail(email: string): string {
  return (email ?? "").trim().toLowerCase();
}

/** E-mail com formato válido e que não é de conta aposentada (old_...). */
export function isValidNewUserEmail(email: string): boolean {
  const e = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return false;
  return !isRetiredAccount(e);
}

export function isValidNewUserPassword(password: string): boolean {
  return typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH;
}
