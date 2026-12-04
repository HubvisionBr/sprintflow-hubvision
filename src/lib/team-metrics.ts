import { workedMinutes } from "@/lib/work-time";
import { supabase } from "@/integrations/supabase/client";

/**
 * Métricas da equipe para a tela de Métricas. "Concluída no período" vem, sempre que possível,
 * do histórico de atividades (momento em que a tarefa chegou em "Concluído"), não de
 * updated_at — editar o título de uma tarefa antiga não a faz parecer uma entrega nova.
 */

const ITEM_COLUMNS =
  "id, title, project_id, assignee_id, user_id, status, actual_hours, actual_minutes, estimated_hours, due_date, created_at";

export type MetricsItem = {
  id: string;
  title: string;
  project_id: string | null;
  assignee_id: string | null;
  user_id: string;
  status: string;
  actual_hours: number | null;
  actual_minutes?: number | null;
  estimated_hours: number | null;
  due_date: string | null;
  created_at: string;
  /** Primeira saída de "A fazer" (migration da Onda 1); ausente em bancos antigos. */
  started_at?: string | null;
};

export type DoneMetricsItem = MetricsItem & { done_at: string; done_by: string | null };

export type TeamMetricsData = {
  done: DoneMetricsItem[];
  previousDoneCount: number;
  open: MetricsItem[];
  /** Agora, na coluna Impedida (não entram em "em andamento"). */
  blocked: MetricsItem[];
  overdue: MetricsItem[];
};

/**
 * Tarefas concluídas desde `from`. Toda tarefa que chegou em "Concluído" depois de `from`
 * tem updated_at depois disso, então basta olhar essas e descobrir quando cada uma foi
 * concluída: pelo histórico de atividades, ou por updated_at quando não há histórico
 * (tarefas antigas, de antes do histórico funcionar).
 */
async function fetchDoneSince(from: string, to: string): Promise<DoneMetricsItem[]> {
  const candidates: MetricsItem[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("roadmap_items")
      // "*": traz started_at (tempo de ciclo) quando a migration da Onda 1 já rodou.
      .select("*")
      .eq("status", "done")
      .gte("updated_at", from)
      .order("updated_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    candidates.push(...((data ?? []) as MetricsItem[]));
    if (!data || data.length < 1000) break;
  }

  // Última vez que cada uma chegou em "Concluído" (se foi e voltou, vale a última).
  const last = new Map<string, { at: string; by: string | null }>();
  const ids = candidates.map((c) => c.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("roadmap_item_activity")
      .select("roadmap_item_id, user_id, created_at")
      .eq("to_value", "done")
      .in("action", ["created", "status_change"])
      .in("roadmap_item_id", ids.slice(i, i + 200))
      .order("created_at", { ascending: true });
    if (error) throw error;
    for (const e of data ?? []) last.set(e.roadmap_item_id, { at: e.created_at, by: e.user_id });
  }

  return candidates
    .map((it) => {
      const d = last.get(it.id);
      const { updated_at, ...rest } = it as MetricsItem & { updated_at: string };
      return { ...rest, done_at: d?.at ?? updated_at, done_by: d?.by ?? null };
    })
    .filter((it) => {
      const t = new Date(it.done_at).getTime();
      return t >= new Date(from).getTime() && t < new Date(to).getTime();
    });
}

export async function fetchTeamMetrics(days: number, now: Date): Promise<TeamMetricsData> {
  const to = now.toISOString();
  const from = new Date(now.getTime() - days * 86400_000).toISOString();
  const prevFrom = new Date(now.getTime() - 2 * days * 86400_000).toISOString();

  const [doneBothPeriods, open, blocked, overdue] = await Promise.all([
    fetchDoneSince(prevFrom, to),
    supabase
      .from("roadmap_items")
      .select(ITEM_COLUMNS)
      .in("status", ["in_progress", "testing"])
      .limit(1000)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as MetricsItem[];
      }),
    supabase
      .from("roadmap_items")
      .select(ITEM_COLUMNS)
      .eq("status", "blocked")
      .limit(1000)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as MetricsItem[];
      }),
    supabase
      .from("roadmap_items")
      .select(ITEM_COLUMNS)
      .neq("status", "done")
      .not("due_date", "is", null)
      .lt("due_date", to)
      .limit(1000)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as MetricsItem[];
      }),
  ]);

  const fromMs = new Date(from).getTime();
  const done = doneBothPeriods.filter((it) => new Date(it.done_at).getTime() >= fromMs);
  return { done, previousDoneCount: doneBothPeriods.length - done.length, open, blocked, overdue };
}

export const ownerOf = (it: MetricsItem & { done_by?: string | null }) =>
  it.assignee_id ?? it.done_by ?? it.user_id;

/** "lucas.silva@empresa.com" → "Lucas Silva". */
export function personName(email: string | null | undefined) {
  if (!email) return "Sem responsável";
  // Apelido (sem @) aparece do jeito que a pessoa escreveu.
  if (!email.includes("@")) return email.trim() || "Sem responsável";
  const base = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  return base.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) || email;
}

export type PersonMetrics = {
  id: string;
  name: string;
  done: number;
  /** Minutos apontados nas tarefas concluídas. */
  minutes: number;
  open: number;
  overdue: number;
};

export function metricsByPerson(data: TeamMetricsData, emails: Map<string, string>): PersonMetrics[] {
  const rows = new Map<string, PersonMetrics>();
  const row = (id: string) => {
    if (!rows.has(id)) {
      rows.set(id, { id, name: personName(emails.get(id)), done: 0, minutes: 0, open: 0, overdue: 0 });
    }
    return rows.get(id)!;
  };
  for (const it of data.done) {
    const r = row(ownerOf(it));
    r.done++;
    r.minutes += workedMinutes(it) ?? 0;
  }
  for (const it of data.open) row(ownerOf(it)).open++;
  for (const it of data.overdue) row(ownerOf(it)).overdue++;
  return [...rows.values()].sort((a, b) => b.done - a.done || b.minutes - a.minutes || a.name.localeCompare(b.name));
}

/** Entregas e minutos apontados por dia, com todos os dias do período (inclusive os zerados). */
export function dailySeries(done: DoneMetricsItem[], days: number, now: Date) {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const buckets = new Map<string, { label: string; done: number; minutes: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    buckets.set(key(d), {
      label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
      done: 0,
      minutes: 0,
    });
  }
  for (const it of done) {
    const b = buckets.get(key(new Date(it.done_at)));
    if (!b) continue;
    b.done++;
    b.minutes += workedMinutes(it) ?? 0;
  }
  return [...buckets.values()];
}

/** Média de dias entre criar a tarefa e concluí-la. */
export function averageLeadTimeDays(done: DoneMetricsItem[]) {
  if (!done.length) return null;
  const total = done.reduce(
    (s, it) => s + Math.max(0, new Date(it.done_at).getTime() - new Date(it.created_at).getTime()),
    0
  );
  return Math.round((total / done.length / 86400_000) * 10) / 10;
}

/**
 * Mediana de horas entre começar (sair de "A fazer") e concluir. Mediana em vez de média:
 * uma tarefa esquecida por um mês não distorce o número do time. Tarefas registradas já
 * concluídas (pela IA ou depois do fato: início e conclusão no mesmo minuto) ficam de fora,
 * senão puxam o tempo de ciclo para zero.
 */
export function medianCycleTimeHours(done: DoneMetricsItem[]) {
  const hours = done
    .filter((it) => it.started_at)
    .map((it) => (new Date(it.done_at).getTime() - new Date(it.started_at!).getTime()) / 3600_000)
    .filter((h) => h >= 1 / 60)
    .sort((a, b) => a - b);
  if (!hours.length) return null;
  const mid = Math.floor(hours.length / 2);
  return hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;
}

/** 5 h, 1,5 dia, 12 dias. */
export function formatCycleTime(hours: number) {
  if (hours < 24) return `${Math.max(1, Math.round(hours))} h`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days.toLocaleString("pt-BR")} dia${days >= 2 ? "s" : ""}`;
}
