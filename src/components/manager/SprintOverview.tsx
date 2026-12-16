import type { ReactNode } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowRight, CalendarDays, CirclePlus, ListChecks, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CountUp } from "@/components/manager/CountUp";
import { cn, parseLocalDate } from "@/lib/utils";
import { isoToDisplay } from "@/lib/dates";
import {
  bucketOf,
  dayProgress,
  managerPlan,
  plannedProgress,
  sprintDays,
  type ManagerSprint,
  type SprintDay,
} from "@/lib/manager";

const dayText = (iso: string, pattern: string) => format(parseLocalDate(iso)!, pattern, { locale: ptBR });
const shortDate = (iso: string) => isoToDisplay(iso).slice(0, 5);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * As três respostas da tela: quantos dias faltam, quantas planejadas estão feitas e quantas
 * entraram depois. Cada card tem um número grande, uma barra e duas linhas, e nada mais.
 */
export function SprintOverview({
  sprint,
  today,
  onDay,
  onAdded,
  onScope,
}: {
  sprint: ManagerSprint;
  today: string;
  onDay: (day: string) => void;
  onAdded: (day: string) => void;
  onScope: (scope: "planned" | "unplanned") => void;
}) {
  const work = plannedProgress(sprint.items);
  const extra = sprint.items.filter((i) => managerPlan(i) === "unplanned");
  const extraDone = extra.filter((i) => bucketOf(i) === "done").length;
  const pending = sprint.status === "closed" || today > sprint.week_end ? "Ficaram pendentes" : "Faltam";

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <DaysCard sprint={sprint} today={today} onDay={onDay} onAdded={onAdded} />
      <CountCard
        icon={ListChecks}
        title="Planejadas"
        value={work.done}
        unit={`de ${work.total} ${plural(work.total, "feita", "feitas")}`}
        percent={work.percent}
        rows={[
          ["Concluído", `${work.percent}%`],
          [pending, String(work.total - work.done)],
        ]}
        delay={70}
        onClick={() => onScope("planned")}
      />
      <CountCard
        icon={CirclePlus}
        title="Não planejadas"
        value={extra.length}
        unit={plural(extra.length, "entrou depois", "entraram depois")}
        percent={extra.length ? Math.round((extraDone / extra.length) * 100) : 0}
        rows={[
          ["Feitas", String(extraDone)],
          [pending, String(extra.length - extraDone)],
        ]}
        delay={140}
        onClick={() => onScope("unplanned")}
      />
    </div>
  );
}

function CardTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-base font-semibold">
      <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />
      {children}
    </span>
  );
}

function BigNumber({ value, unit }: { value: number; unit: string }) {
  return (
    <span className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <span className="text-6xl font-bold leading-none tracking-tight tabular-nums">
        <CountUp value={value} />
      </span>
      <span className="text-base text-muted-foreground">{unit}</span>
    </span>
  );
}

function Rows({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <span className="mt-3 block space-y-1.5">
      {rows.map(([label, value]) => (
        <span key={label} className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">{label}</span>
          <span className="text-base font-semibold tabular-nums">{value}</span>
        </span>
      ))}
    </span>
  );
}

/** Clicar mostra só estas na lista. */
function CountCard({
  icon,
  title,
  value,
  unit,
  percent,
  rows,
  delay,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  value: number;
  unit: string;
  percent: number;
  rows: [label: string, value: string][];
  delay: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "group block rounded-lg border bg-card p-5 text-left text-card-foreground shadow-sm transition-[border-color,box-shadow] duration-200 sm:p-6",
        "hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-fade-up"
      )}
    >
      <span className="flex items-center justify-between">
        <CardTitle icon={icon}>{title}</CardTitle>
        <ArrowRight
          className="h-4 w-4 text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden
        />
      </span>
      <BigNumber value={value} unit={unit} />
      <span aria-hidden className="mt-5 block h-3 overflow-hidden rounded-full bg-secondary">
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-500 motion-safe:animate-reveal",
            percent === 100 ? "bg-success" : "bg-primary"
          )}
          style={{ width: `${percent}%` }}
        />
      </span>
      <Rows rows={rows} />
    </button>
  );
}

function DaysCard({
  sprint,
  today,
  onDay,
  onAdded,
}: {
  sprint: ManagerSprint;
  today: string;
  onDay: (day: string) => void;
  onAdded: (day: string) => void;
}) {
  const days = sprintDays(sprint, sprint.items, today);
  const time = dayProgress(sprint, today);
  const over = sprint.status === "closed" || today > sprint.week_end;
  const soon = !over && today < sprint.week_start;
  const value = over || soon ? time.total : time.left;
  const unit = over || soon
    ? plural(value, "dia útil", "dias úteis")
    : value === 0
      ? "dias restantes: hoje é o último"
      : plural(value, "dia útil restante", "dias úteis restantes");
  const onWorkDay = time.finished < time.current;
  const rows: [string, string][] = over
    ? [
        ["Começou em", shortDate(sprint.week_start)],
        ["Terminou em", shortDate(sprint.week_end)],
      ]
    : soon
      ? [
          ["Começa em", shortDate(sprint.week_start)],
          ["Termina em", shortDate(sprint.week_end)],
        ]
      : [
          [onWorkDay ? "Hoje é o dia" : "Já passaram", `${time.current} de ${time.total}`],
          ["Termina em", shortDate(sprint.week_end)],
        ];

  return (
    <Card className="p-5 motion-safe:animate-fade-up sm:p-6">
      <CardTitle icon={CalendarDays}>Dias da sprint</CardTitle>
      <BigNumber value={value} unit={unit} />
      <div role="group" aria-label="Dias da sprint" className="-my-2 mt-3 flex gap-0.5">
        {days.map((d, i) => (
          <DayCell key={d.date} day={d} index={i} filled={over || d.state !== "future"} onDay={onDay} onAdded={onAdded} />
        ))}
      </div>
      <Rows rows={rows} />
    </Card>
  );
}

/** Um dia na barra. O que aconteceu nele aparece ao passar o mouse; ao clicar ou tocar, dá para abrir na lista. */
function DayCell({
  day,
  index,
  filled,
  onDay,
  onAdded,
}: {
  day: SprintDay;
  index: number;
  filled: boolean;
  onDay: (day: string) => void;
  onAdded: (day: string) => void;
}) {
  const name = `${dayText(day.date, "EEEE, dd/MM")}${day.state === "today" ? " (hoje)" : ""}`;
  const done = day.done ? `${day.done} ${plural(day.done, "concluída", "concluídas")}` : "";
  const added = day.added ? `${day.added} ${plural(day.added, "não planejada nova", "não planejadas novas")}` : "";
  const summary = [done, added].filter(Boolean).join(" · ") || (day.state === "future" ? "ainda não chegou" : "nada concluído");
  const link =
    "flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${name}: ${summary}`}
              className="group min-w-0 flex-1 rounded-md py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "block h-3 overflow-hidden rounded-sm bg-secondary transition-opacity group-hover:opacity-75",
                  day.state === "today" && "motion-safe:animate-today-pulse"
                )}
              >
                {filled && (
                  <span
                    className={cn("block h-full motion-safe:animate-reveal", day.work ? "bg-primary" : "bg-primary/40")}
                    style={{ animationDelay: `${index * 60}ms`, animationDuration: "0.4s" }}
                  />
                )}
              </span>
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {name}: {summary}
        </TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-64 p-2">
        <p className="px-2 pb-1 pt-1.5 text-sm font-semibold first-letter:uppercase">{name}</p>
        {done && (
          <PopoverClose className={link} onClick={() => onDay(day.date)}>
            {done} <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          </PopoverClose>
        )}
        {added && (
          <PopoverClose className={link} onClick={() => onAdded(day.date)}>
            {added} <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          </PopoverClose>
        )}
        {!done && !added && <p className="px-2 pb-1.5 text-sm text-muted-foreground first-letter:uppercase">{summary}</p>}
      </PopoverContent>
    </Popover>
  );
}
