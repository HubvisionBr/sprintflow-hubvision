/**
 * Tempo TRABALHADO (apontamento das tarefas e do Diário), sempre em minutos inteiros.
 *
 * Não use para tempo de relógio (há 3h, tempo de ciclo, dias restantes, horário de envio):
 * esses continuam em horas e dias, com as funções próprias de cada tela.
 */

export type WorkTimeUnit = "min" | "h";

const intFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const hoursFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Minutos de uma linha, com reserva nas horas para linhas antigas sem a coluna de minutos. */
export function workedMinutes(item: { actual_minutes?: number | null; actual_hours?: number | null }): number | null {
  if (item.actual_minutes != null) return Number(item.actual_minutes);
  if (item.actual_hours != null) return Math.round(Number(item.actual_hours) * 60);
  return null;
}

export function estimatedMinutes(item: { estimated_minutes?: number | null; estimated_hours?: number | null }): number | null {
  if (item.estimated_minutes != null) return Number(item.estimated_minutes);
  if (item.estimated_hours != null) return Math.round(Number(item.estimated_hours) * 60);
  return null;
}

/** "45 min", "1h", "2h 30min", "20h 50min". Para totais e troféus. */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${intFmt.format(h)}h` : `${intFmt.format(h)}h ${m}min`;
}

/** Na unidade escolhida pela pessoa: "1.250 min" ou "20h 50min". */
export function formatWorkTime(minutes: number, unit: WorkTimeUnit): string {
  if (unit === "min") return `${intFmt.format(Math.max(0, Math.round(minutes)))} min`;
  return formatMinutes(minutes);
}

/** Valor numérico para eixos e barras de gráfico: minutos inteiros ou horas com 1 casa. */
export function workTimeValue(minutes: number, unit: WorkTimeUnit): number {
  return unit === "min" ? Math.round(minutes) : Math.round((minutes / 60) * 10) / 10;
}

/** Rótulo curto de um valor de gráfico já convertido por workTimeValue. */
export function formatWorkTimeValue(value: number, unit: WorkTimeUnit): string {
  return unit === "min" ? `${intFmt.format(value)} min` : `${hoursFmt.format(value)} h`;
}

/**
 * Lê o que a pessoa digitou. Aceita minutos ("90") e, por conveniência, horas com minutos
 * ("1h30", "1h 30min", "2h", "1:30"). Devolve minutos inteiros ou null se não entender.
 */
export function parseMinutesInput(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);

  const clock = text.match(/^(\d+):([0-5]?\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  const hm = text.match(/^(\d+(?:[.,]\d+)?)h(?:(\d+)(?:min|m)?)?$/);
  if (hm) {
    const hours = Number(hm[1].replace(",", "."));
    const mins = hm[2] ? Number(hm[2]) : 0;
    if (Number.isNaN(hours) || mins >= 60) return null;
    return Math.round(hours * 60) + mins;
  }

  const onlyMin = text.match(/^(\d+)(?:min|m)$/);
  if (onlyMin) return Number(onlyMin[1]);
  return null;
}

/** Abaixo disso, avisamos: a pessoa pode ter digitado horas achando que eram minutos. */
export const SUSPICIOUSLY_LOW_MINUTES = 5;

/** Atalhos dos campos de apontamento. */
export const MINUTE_SHORTCUTS = [15, 30, 60, 90, 120] as const;

const UNIT_KEY = "sprintflow:work-time-unit";

export function readWorkTimeUnit(): WorkTimeUnit {
  try {
    return window.localStorage.getItem(UNIT_KEY) === "min" ? "min" : "h";
  } catch {
    return "h";
  }
}

export function saveWorkTimeUnit(unit: WorkTimeUnit) {
  try {
    window.localStorage.setItem(UNIT_KEY, unit);
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
}
