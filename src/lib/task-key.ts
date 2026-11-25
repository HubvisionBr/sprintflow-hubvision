/**
 * Chave legível da tarefa (PC-12), nome de branch e o aviso de tarefa parada.
 * O prefixo é do projeto e o número é dado pelo banco (trigger track_roadmap_item).
 */

export function taskKey(prefix: string | null | undefined, number: number | null | undefined) {
  return prefix && number ? `${prefix}-${number}` : null;
}

/** "PC-12" + "Ajustar login do Google" → "pc-12-ajustar-login-do-google" (no máximo 60 caracteres). */
export function branchName(key: string, title: string) {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const full = slug ? `${key.toLowerCase()}-${slug}` : key.toLowerCase();
  return full.length > 60 ? full.slice(0, 60).replace(/-+[^-]*$/, "") || full.slice(0, 60) : full;
}

// Mesma regra do resumo diário do WhatsApp (edge function team-reports).
export { STALE_AFTER_DAYS, staleDays } from "../../supabase/functions/team-reports/format";
