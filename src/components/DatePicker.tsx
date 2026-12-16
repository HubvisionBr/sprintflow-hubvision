import { useEffect, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  PERIOD_PRESETS,
  isoToDisplay,
  maskDate,
  parseTypedDate,
  presetFor,
  presetRange,
  rangeLabel,
  toIsoDate,
  type PeriodPreset,
} from "@/lib/dates";

/** Campo de texto com máscara dd/mm/aaaa: aceita a data quando ela fica completa e válida. */
function TypedDate({
  value,
  onCommit,
  autoFocus,
  ariaLabel,
}: {
  value: string;
  onCommit: (iso: string) => void;
  autoFocus?: boolean;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(isoToDisplay(value));
  useEffect(() => setText(isoToDisplay(value)), [value]);
  const invalid = text.length === 10 && !parseTypedDate(text);

  return (
    <div className="space-y-1">
      <input
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        aria-label={ariaLabel ?? "Digite a data"}
        placeholder="dd/mm/aaaa"
        value={text}
        aria-invalid={invalid}
        onChange={(e) => {
          const masked = maskDate(e.target.value);
          setText(masked);
          const iso = parseTypedDate(masked);
          if (iso) onCommit(iso);
        }}
        onBlur={() => {
          if (text && !parseTypedDate(text)) setText(isoToDisplay(value));
        }}
        className={cn(
          "h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          invalid && "border-destructive focus-visible:ring-destructive"
        )}
      />
      {invalid && <p className="text-xs text-destructive">Essa data não existe.</p>}
    </div>
  );
}

const triggerClass =
  "flex h-10 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm ring-offset-background transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Seletor de uma data: botão que abre um calendário pequeno, com o campo para digitar
 * (dd/mm/aaaa) e os atalhos Hoje / Limpar. O valor é "yyyy-mm-dd".
 */
export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Escolha a data",
  clearable = false,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = parseLocalDate(value) ?? undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button id={id} type="button" disabled={disabled} className={triggerClass}>
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn("flex-1 truncate", !value && "text-muted-foreground")}>
            {selected ? format(selected, "dd 'de' MMM 'de' yyyy", { locale: ptBR }) : placeholder}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <div className="border-b p-3">
          <TypedDate value={value} onCommit={onChange} autoFocus />
        </div>
        <Calendar
          mode="single"
          locale={ptBR}
          selected={selected}
          defaultMonth={selected}
          classNames={{ day_today: "font-semibold text-primary" }}
          onSelect={(d) => {
            if (!d) return;
            onChange(toIsoDate(d));
            setOpen(false);
          }}
        />
        <div className="flex items-center justify-between gap-2 border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(toIsoDate(new Date()));
              setOpen(false);
            }}
          >
            Hoje
          </Button>
          {clearable && value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Limpar
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Intervalo no calendário: pontas na cor da marca, o meio bem suave. */
const RANGE_CLASSES = {
  cell: "h-9 w-9 p-0 text-center text-sm relative focus-within:relative focus-within:z-20 [&:has(.day-range-middle)]:bg-primary/10 [&:has(.day-range-start)]:rounded-l-md [&:has(.day-range-end)]:rounded-r-md [&:has(.day-range-start)]:bg-primary/10 [&:has(.day-range-end)]:bg-primary/10",
  day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
  day_range_start: "day-range-start !bg-primary !text-primary-foreground rounded-md",
  day_range_end: "day-range-end !bg-primary !text-primary-foreground rounded-md",
  day_range_middle: "day-range-middle !bg-transparent !text-foreground rounded-none",
  day_today: "font-semibold text-primary",
};

/**
 * Início e fim no mesmo calendário, sempre à vista: o 1º clique marca o início, o 2º marca o
 * fim. Também dá para digitar. Os dias em `busy` aparecem riscados (já têm dono), mas podem
 * ser escolhidos; quem usa decide o que fazer.
 */
export function RangeCalendar({
  start,
  end,
  onChange,
  busy = [],
  disabled,
}: {
  start: string;
  end: string;
  onChange: (range: { start: string; end: string }) => void;
  busy?: { start: string; end: string }[];
  disabled?: boolean;
}) {
  const from = parseLocalDate(start) ?? undefined;
  const to = parseLocalDate(end) ?? undefined;
  const [month, setMonth] = useState<Date | undefined>(from);
  const pickingEnd = !!start && !end;

  useEffect(() => {
    if (from && !end) return;
    if (from) setMonth(from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  return (
    <div className={cn("rounded-lg border", disabled && "pointer-events-none opacity-60")}>
      <div className="grid grid-cols-2 gap-2 border-b p-3">
        <label className="space-y-1">
          <span className={cn("text-xs font-medium", pickingEnd ? "text-muted-foreground" : "text-foreground")}>Início</span>
          <TypedDate ariaLabel="Início" value={start} onCommit={(iso) => onChange({ start: iso, end })} />
        </label>
        <label className="space-y-1">
          <span className={cn("text-xs font-medium", pickingEnd ? "text-primary" : "text-foreground")}>
            {pickingEnd ? "Fim: escolha no calendário" : "Fim"}
          </span>
          <TypedDate ariaLabel="Fim" value={end} onCommit={(iso) => onChange({ start, end: iso })} />
        </label>
      </div>
      <Calendar
        mode="range"
        locale={ptBR}
        month={month}
        onMonthChange={setMonth}
        selected={from ? { from, to } : undefined}
        onDayClick={(d) => {
          const iso = toIsoDate(d);
          if (pickingEnd && iso >= start) onChange({ start, end: iso });
          else onChange({ start: iso, end: "" });
        }}
        modifiers={{ busy: busy.flatMap((b) => {
          const f = parseLocalDate(b.start);
          const t = parseLocalDate(b.end);
          return f && t ? [{ from: f, to: t }] : [];
        }) }}
        modifiersClassNames={{ busy: "underline decoration-dotted decoration-2 underline-offset-4" }}
        className="mx-auto w-fit"
        classNames={RANGE_CLASSES}
      />
    </div>
  );
}

/**
 * Filtro de período em dois controles lado a lado:
 *   1. lista de períodos rápidos (Qualquer data, Hoje, Últimos 7 dias…);
 *   2. botão de calendário para datas específicas: abre uma janela compacta com os campos
 *      "De" e "Até" para digitar e um calendário; só vale ao clicar em Aplicar.
 * Valores "yyyy-mm-dd" ("" = sem limite).
 */
export function PeriodFilter({
  id,
  from,
  to,
  onChange,
}: {
  id?: string;
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const current = presetFor(from, to);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ from, to });

  // Ao abrir, começa das datas aplicadas.
  useEffect(() => {
    if (open) setDraft({ from, to });
  }, [open, from, to]);

  const range: DateRange | undefined =
    draft.from || draft.to
      ? { from: parseLocalDate(draft.from) ?? undefined, to: parseLocalDate(draft.to) ?? undefined }
      : undefined;
  const draftValid = !draft.from || !draft.to || draft.from <= draft.to;

  return (
    <div className="flex gap-2">
      <Select
        value={current}
        onValueChange={(v) => {
          if (v === "custom") {
            setOpen(true);
            return;
          }
          onChange(presetRange(v as PeriodPreset));
        }}
      >
        <SelectTrigger id={id} className="min-w-0 flex-1">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIOD_PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
          <SelectItem value="custom">{current === "custom" ? rangeLabel(from, to) : "Datas específicas…"}</SelectItem>
        </SelectContent>
      </Select>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={cn("h-10 w-10 shrink-0", current === "custom" && "border-primary/50 bg-primary/5 text-primary")}
            aria-label="Escolher datas específicas"
            title="Datas específicas"
          >
            <CalendarDays className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[19rem] p-0">
          <div className="space-y-2 border-b p-3">
            <p className="text-sm font-semibold">Datas específicas</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">De</span>
                <TypedDate ariaLabel="Data inicial" value={draft.from} onCommit={(iso) => setDraft((d) => ({ ...d, from: iso }))} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Até</span>
                <TypedDate ariaLabel="Data final" value={draft.to} onCommit={(iso) => setDraft((d) => ({ ...d, to: iso }))} />
              </label>
            </div>
            {!draftValid && <p className="text-xs text-destructive">A data final vem antes da inicial.</p>}
          </div>
          <Calendar
            mode="range"
            locale={ptBR}
            selected={range}
            defaultMonth={range?.from ?? range?.to}
            onSelect={(r) => setDraft({ from: r?.from ? toIsoDate(r.from) : "", to: r?.to ? toIsoDate(r.to) : "" })}
            className="mx-auto w-fit"
            classNames={RANGE_CLASSES}
          />
          <div className="flex justify-between gap-2 border-t p-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ from: "", to: "" })}>
              Limpar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!draftValid}
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              Aplicar
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
