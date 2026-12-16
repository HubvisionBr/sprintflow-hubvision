import { format } from "date-fns";

/**
 * Origem da atividade, decidida pelo banco (roadmap_items.plan_origin):
 * planned = veio do planning; unplanned = criada depois de finalizar; before = já existia antes.
 */
export type PlanOrigin = "planned" | "unplanned" | "before";

export type PlanTask = {
  /** Vem da migration 20270107000000_origem_e_topo; sem ela, undefined. */
  plan_origin?: string | null;
  created_at?: string | null;
  user_id?: string | null;
  plan_set_by?: string | null;
  plan_set_at?: string | null;
  /** Pedido do gestor: "now" = para a sprint; "next" = esperando o planning; null = não é. */
  manager_ask?: string | null;
};

export const PLAN_LABEL: Record<PlanOrigin, string> = {
  planned: "Planejada",
  unplanned: "Não planejada",
  before: "Antes do planning",
};

/** null = nada a mostrar: a atividade é de antes do planning ou o banco ainda não tem o campo. */
export const planOf = (t: PlanTask): PlanOrigin | null =>
  t.plan_origin === "planned" || t.plan_origin === "unplanned" ? t.plan_origin : null;

/** Na semana do planning dá para dizer mais: o que entrou depois sem ser novo já existia antes. */
export function weekPlanOf(t: PlanTask & { added_after_sprint_start?: boolean | null }): PlanOrigin | null {
  const known = planOf(t);
  if (known || !t.added_after_sprint_start) return known;
  return t.plan_origin === undefined ? "unplanned" : "before";
}

export const planWhen = (iso: string) => format(new Date(iso), "dd/MM 'às' HH:mm");

/** O texto completo do selo: o que significa, quando nasceu, quem criou e se o Admin corrigiu. */
export function planText(
  origin: PlanOrigin,
  t: { createdAt?: string | null; createdBy?: string | null; setAt?: string | null; setBy?: string | null }
) {
  const meaning = {
    planned: "Veio do planning.",
    unplanned: "Criada depois de finalizar o planning.",
    before: "Já existia antes de finalizar o planning.",
  }[origin];
  const fixed = t.setAt ? `Selo corrigido em ${planWhen(t.setAt)}${t.setBy ? ` por ${t.setBy}` : ""}.` : null;
  const born = t.createdAt ? `Criada em ${planWhen(t.createdAt)}${t.createdBy ? ` por ${t.createdBy}` : ""}.` : null;
  return [fixed ?? meaning, born].filter(Boolean).join(" ");
}

/** Banco antes da migration dos selos. */
export const isMissingFunction = (error: { code?: string } | null) => error?.code === "PGRST202";
