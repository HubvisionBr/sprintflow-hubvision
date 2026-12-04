import { format, isValid, parse } from "date-fns";
import { parseLocalDate } from "@/lib/utils";

/** Datas dos seletores trafegam como "yyyy-mm-dd" (o mesmo formato do banco). */
export const toIsoDate = (d: Date) => format(d, "yyyy-MM-dd");

/** "2026-12-07" → "07/12/2026" ("" se vazio ou inválido). */
export const isoToDisplay = (iso: string) => {
  const d = parseLocalDate(iso);
  return d ? format(d, "dd/MM/yyyy") : "";
};

/** "07122026" / "07/12/2026" → "07/12/2026" enquanto a pessoa digita. */
export function maskDate(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** "07/12/2026" → "2026-12-07"; null se incompleta ou se a data não existe (ex.: 31/02). */
export function parseTypedDate(text: string): string | null {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return null;
  const d = parse(text, "dd/MM/yyyy", new Date());
  return isValid(d) && format(d, "dd/MM/yyyy") === text ? toIsoDate(d) : null;
}

/** "01/12 – 07/12/2026", "A partir de 01/12/2026", "Até 07/12/2026" ou "". */
export function rangeLabel(from: string, to: string) {
  const f = parseLocalDate(from);
  const t = parseLocalDate(to);
  if (f && t) {
    const sameYear = f.getFullYear() === t.getFullYear();
    return `${format(f, sameYear ? "dd/MM" : "dd/MM/yyyy")} – ${format(t, "dd/MM/yyyy")}`;
  }
  if (f) return `A partir de ${format(f, "dd/MM/yyyy")}`;
  if (t) return `Até ${format(t, "dd/MM/yyyy")}`;
  return "";
}

export type PeriodPreset = "any" | "today" | "7d" | "30d" | "month";

export const PERIOD_PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: "any", label: "Qualquer data" },
  { value: "today", label: "Hoje" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "month", label: "Este mês" },
];

/** Datas de um período rápido, contadas a partir de `today`. */
export function presetRange(preset: PeriodPreset, today = new Date()): { from: string; to: string } {
  const t = toIsoDate(today);
  const back = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return toIsoDate(d);
  };
  switch (preset) {
    case "today":
      return { from: t, to: t };
    case "7d":
      return { from: back(6), to: t };
    case "30d":
      return { from: back(29), to: t };
    case "month":
      return { from: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: t };
    default:
      return { from: "", to: "" };
  }
}

/** Qual período rápido corresponde às datas; "custom" quando são datas escolhidas à mão. */
export function presetFor(from: string, to: string, today = new Date()): PeriodPreset | "custom" {
  for (const p of PERIOD_PRESETS) {
    const r = presetRange(p.value, today);
    if (r.from === from && r.to === to) return p.value;
  }
  return "custom";
}
