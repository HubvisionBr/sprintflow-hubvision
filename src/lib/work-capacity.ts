import { supabase } from "@/integrations/supabase/client";
import { formatMinutes, parseMinutesInput } from "@/lib/work-time";

/**
 * Jornada de cada pessoa (horas disponíveis), usada na carga semanal do Planning.
 * Guardada em minutos por dia + dias de trabalho (ISO: 1 = segunda … 7 = domingo).
 * O total da semana é sempre calculado.
 */
export type WorkCapacity = { work_minutes_per_day: number; work_days: number[] };

export const DEFAULT_CAPACITY: WorkCapacity = { work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] };

/** Atalhos de jornada diária (minutos). */
export const DAILY_PRESETS = [240, 360, 480] as const;
export const MAX_DAILY_MINUTES = 720;

export const WEEKDAYS: { iso: number; short: string; letter: string; name: string }[] = [
  { iso: 1, short: "seg", letter: "S", name: "Segunda" },
  { iso: 2, short: "ter", letter: "T", name: "Terça" },
  { iso: 3, short: "qua", letter: "Q", name: "Quarta" },
  { iso: 4, short: "qui", letter: "Q", name: "Quinta" },
  { iso: 5, short: "sex", letter: "S", name: "Sexta" },
  { iso: 6, short: "sáb", letter: "S", name: "Sábado" },
  { iso: 7, short: "dom", letter: "D", name: "Domingo" },
];

/** Minutos disponíveis na semana: jornada × dias de trabalho (menos dias de folga/feriado, se houver). */
export function weeklyCapacityMinutes(c: WorkCapacity, daysOff: number[] = []) {
  const days = new Set(c.work_days.filter((d) => !daysOff.includes(d)));
  return Math.max(0, c.work_minutes_per_day) * days.size;
}

/** "seg a sex", "seg, qua e sex", "seg a qua e sáb", "nenhum dia". */
export function formatWorkDays(days: number[]) {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (!sorted.length) return "nenhum dia";
  if (sorted.length === 7) return "todos os dias";
  const groups: number[][] = [];
  for (const d of sorted) {
    const last = groups[groups.length - 1];
    if (last && d === last[last.length - 1] + 1) last.push(d);
    else groups.push([d]);
  }
  const short = (d: number) => WEEKDAYS[d - 1].short;
  const parts = groups.flatMap((g) => (g.length >= 3 ? [`${short(g[0])} a ${short(g[g.length - 1])}`] : g.map(short)));
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** "8h/dia · seg a sex · 40h/semana". */
export function formatCapacity(c: WorkCapacity) {
  const daily = c.work_minutes_per_day ? formatMinutes(c.work_minutes_per_day) : "0h";
  return `${daily}/dia · ${formatWorkDays(c.work_days)} · ${formatMinutes(weeklyCapacityMinutes(c))}/semana`;
}

/** Jornada de todas as pessoas (Admin enxerga todos os perfis). Banco sem a migration: mapa vazio. */
export async function fetchCapacities() {
  const { data, error } = await supabase.from("profiles").select("id, work_minutes_per_day, work_days");
  if (error) throw error;
  return new Map((data ?? []).map((p) => [p.id, { work_minutes_per_day: p.work_minutes_per_day, work_days: p.work_days }]));
}

export async function saveCapacity(userId: string, c: WorkCapacity) {
  const { error } = await supabase.rpc("set_work_capacity", {
    _user_id: userId,
    _minutes_per_day: c.work_minutes_per_day,
    _work_days: c.work_days,
  });
  if (error) throw error;
}

/** Para tabelas: { weekly: "40h", detail: "8h/dia · seg a sex" }. */
export function formatMinutesShort(c: WorkCapacity) {
  const weekly = weeklyCapacityMinutes(c);
  return {
    weekly: weekly ? formatMinutes(weekly) : "0h",
    detail: `${c.work_minutes_per_day ? formatMinutes(c.work_minutes_per_day) : "0h"}/dia · ${formatWorkDays(c.work_days)}`,
  };
}

/**
 * Lê a jornada digitada. Número sozinho é HORA ("8", "7,5"); também aceita "7h30", "7:30".
 * Devolve minutos ou null.
 */
export function parseDailyInput(raw: string): number | null {
  const t = raw.trim().replace(",", ".");
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
  return parseMinutesInput(raw);
}
