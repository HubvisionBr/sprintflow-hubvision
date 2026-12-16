import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowRight, Gauge, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { TestingProgressBar } from "@/components/TestingProgressBar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CountUp } from "@/components/manager/CountUp";
import { cn, parseLocalDate } from "@/lib/utils";
import { planningLabel, planningLength } from "@/lib/planning";
import {
  bucketOf,
  dayProgress,
  managerPlan,
  plannedProgress,
  sprintDays,
  sprintName,
  sprintPace,
  type ManagerItem,
  type ManagerSprint,
  type Pace,
  type SprintDay,
} from "@/lib/manager";

const PACE: Record<Pace["tone"], { icon: typeof Gauge; text: string }> = {
  ahead: { icon: TrendingUp, text: "text-success" },
  ok: { icon: Gauge, text: "text-info" },
  behind: { icon: TrendingDown, text: "text-warning" },
  none: { icon: Gauge, text: "text-muted-foreground" },
};

const dayText = (iso: string, pattern: string) => format(parseLocalDate(iso)!, pattern, { locale: ptBR });

/**
 * O destaque da tela: quanto está pronto, se está no ritmo e as duas barras, uma sob a outra e
 * com o mesmo começo e fim, para comparar o tempo que passou com o que foi concluído.
 */
export function SprintOverview({
  sprint,
  today,
  day,
  onDay,
  added,
  onAdded,
  onScope,
}: {
  sprint: ManagerSprint;
  today: string;
  day: string | null;
  onDay: (day: string | null) => void;
  added: string | null;
  onAdded: (day: string | null) => void;
  onScope: (scope: "unplanned" | "before") => void;
}) {
  const days = sprintDays(sprint, sprint.items, today);
  const time = dayProgress(sprint, today);
  const work = plannedProgress(sprint.items);
  const unplanned = sprint.items.filter((i) => managerPlan(i) === "unplanned");
  const before = sprint.items.filter((i) => managerPlan(i) === "before");
  const newest = Math.max(...days.map((d) => d.added));
  const pace = sprintPace(sprint, work, today);
  const { icon: PaceIcon, text: paceText } = PACE[pace.tone];
  const length = planningLength(sprint.week_start, sprint.week_end);
  const over = sprint.status === "closed" || today > sprint.week_end;
  const left = over
    ? "encerrada"
    : time.left === 0
      ? "último dia útil"
      : time.left === 1
        ? "falta 1 dia útil"
        : `faltam ${time.left} dias úteis`;

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 via-card to-card p-5 shadow-md motion-safe:animate-fade-up sm:p-7">
      <div className="flex flex-col items-center gap-6 md:flex-row md:gap-8 lg:gap-10">
        <ProgressRing percent={work.percent} done={work.done} total={work.total} />

        <div className="w-full min-w-0 flex-1">
          <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
            {sprintName(sprint)} {pace.verb}{" "}
            <span className={paceText}>
              {pace.label.toLowerCase()} <PaceIcon className="inline h-6 w-6 align-[-0.1em] sm:h-7 sm:w-7" aria-hidden />
            </span>
          </h2>
          {pace.detail && <p className="mt-1 font-medium">{pace.detail}</p>}
          <p className="mt-1 text-sm text-muted-foreground">
            {planningLabel(sprint.week_start, sprint.week_end)} · {length} {length === 1 ? "dia" : "dias"},{" "}
            {time.total === 1 ? "1 útil" : `${time.total} úteis`} · {left}
          </p>
          {sprint.goal && <p className="mt-2 max-w-2xl text-sm">{sprint.goal}</p>}

          <div className="mt-5 space-y-4 sm:space-y-2">
            <BarRow title="Dias" value={`${time.current} de ${time.total}`} side={`${time.percent}%`}>
              <div className="flex gap-1">
                {days.map((d, i) => (
                  <DayCell
                    key={d.date}
                    day={d}
                    index={i}
                    selected={day === d.date}
                    onSelect={() => onDay(day === d.date ? null : d.date)}
                  />
                ))}
              </div>
            </BarRow>
            <BarRow title="Planejadas" value={`${work.done} de ${work.total}`} side={`${work.percent}%`}>
              <div className="h-3.5 overflow-hidden rounded-sm bg-secondary">
                <div className="h-full motion-safe:animate-reveal" style={{ animationDuration: "1.1s" }}>
                  <TestingProgressBar
                    done={work.done}
                    testing={work.testing}
                    total={work.total}
                    trackClassName="bg-transparent"
                    className="h-full rounded-none"
                  />
                </div>
              </div>
            </BarRow>
            {newest > 0 && (
              <BarRow title="Novas" value="não planejadas" side={String(days.reduce((n, d) => n + d.added, 0))}>
                <div className="flex gap-1">
                  {days.map((d, i) => (
                    <AddedCell
                      key={d.date}
                      day={d}
                      index={i}
                      max={newest}
                      selected={added === d.date}
                      onSelect={() => onAdded(added === d.date ? null : d.date)}
                    />
                  ))}
                </div>
              </BarRow>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground sm:pl-28">
            <span>O número acima do dia é quanto foi concluído nele.</span>
            {work.testing > 0 && (
              <span>
                <span className="font-semibold text-foreground">{work.testing}</span> em teste
              </span>
            )}
            <ExtraLink items={unplanned} one="não planejada" many="não planejadas" onClick={() => onScope("unplanned")} />
            <ExtraLink items={before} one="de antes do planning" many="de antes do planning" onClick={() => onScope("before")} />
          </div>
        </div>
      </div>
    </Card>
  );
}

/** "17 não planejadas, 3 concluídas": clicar mostra só elas na lista. */
function ExtraLink({ items, one, many, onClick }: { items: ManagerItem[]; one: string; many: string; onClick: () => void }) {
  if (!items.length) return null;
  const done = items.filter((i) => bucketOf(i) === "done").length;
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-1 rounded text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span>
        <span className="font-semibold text-foreground group-hover:text-primary">{items.length}</span> {items.length === 1 ? one : many},{" "}
        {done} {done === 1 ? "concluída" : "concluídas"}
      </span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
    </button>
  );
}

function ProgressRing({ percent, done, total }: { percent: number; done: number; total: number }) {
  return (
    <div className="relative h-44 w-44 shrink-0 lg:h-48 lg:w-48">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r="52" fill="none" strokeWidth="11" className="stroke-secondary" />
        {percent > 0 && (
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100 100"
            strokeDashoffset={100 - percent}
            className={cn(
              "transition-[stroke-dashoffset] duration-700 motion-safe:animate-ring-fill",
              percent === 100 ? "stroke-success" : "stroke-primary"
            )}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-5xl font-bold leading-none tracking-tight tabular-nums">
          <CountUp value={percent} format={(n) => `${n}%`} />
        </span>
        <span className="mt-1.5 text-center text-xs leading-tight text-muted-foreground">
          {done} de {total}
          <br />
          planejadas
        </span>
      </div>
    </div>
  );
}

/** Uma linha de barra. Todas usam as mesmas colunas: é isso que as mantém alinhadas. */
function BarRow({
  title,
  value,
  side,
  children,
}: {
  title: string;
  value: string;
  /** O número da direita. */
  side: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={`${title}: ${value}`}
      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[6rem_minmax(0,1fr)_3rem]"
    >
      <p className="flex items-baseline gap-2 text-sm leading-tight sm:block">
        <span className="font-semibold sm:block">{title}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{value}</span>
      </p>
      <div className="order-last col-span-2 min-w-0 sm:order-none sm:col-span-1">{children}</div>
      <span className="text-right text-base font-bold tabular-nums">{side}</span>
    </section>
  );
}

/** Número, barra e dia. O número e o dia têm a mesma altura, para a barra ficar no meio da linha. */
function DayCell({
  day,
  index,
  selected,
  onSelect,
}: {
  day: SprintDay;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const name = dayText(day.date, "EEEE, dd/MM");
  const text = day.done === 0 ? "nada concluído" : day.done === 1 ? "1 concluída" : `${day.done} concluídas`;
  const clickable = day.done > 0 || selected;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`${name}: ${text}${day.state === "today" ? " (hoje)" : ""}`}
          aria-disabled={!clickable}
          onClick={() => clickable && onSelect()}
          className={cn(
            "group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md text-xs leading-4 tabular-nums",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !clickable && "cursor-default"
          )}
        >
          <span className={cn("h-4 font-semibold", clickable && "group-hover:text-primary", selected && "text-primary")}>
            {day.done || ""}
          </span>
          <span
            className={cn(
              "h-3.5 w-full rounded-sm bg-secondary ring-offset-2 ring-offset-card transition-shadow",
              day.state === "today" && !selected && "motion-safe:animate-today-pulse",
              selected ? "ring-2 ring-primary" : clickable && "group-hover:ring-2 group-hover:ring-primary/40"
            )}
          >
            {day.state !== "future" && (
              <span
                className={cn("block h-full rounded-sm motion-safe:animate-reveal", day.work ? "bg-primary" : "bg-primary/40")}
                style={{ animationDelay: `${index * 90}ms`, animationDuration: "0.4s" }}
              />
            )}
          </span>
          <span className={cn("h-4", day.state === "today" ? "font-bold text-primary" : "text-muted-foreground")}>
            {dayText(day.date, "dd")}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {name}
        {day.state === "today" && " (hoje)"}: {text}
        {!day.work && " · fora dos dias úteis"}
      </TooltipContent>
    </Tooltip>
  );
}

/** Quantas não planejadas nasceram no dia. Fica na mesma coluna do dia, logo acima. */
function AddedCell({
  day,
  index,
  max,
  selected,
  onSelect,
}: {
  day: SprintDay;
  index: number;
  max: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const name = dayText(day.date, "EEEE, dd/MM");
  const text =
    day.added === 0 ? "nenhuma não planejada" : day.added === 1 ? "1 não planejada criada" : `${day.added} não planejadas criadas`;
  const clickable = day.added > 0 || selected;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`${name}: ${text}`}
          aria-disabled={!clickable}
          onClick={() => clickable && onSelect()}
          className={cn(
            "group flex min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md text-xs leading-4 tabular-nums",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !clickable && "cursor-default"
          )}
        >
          <span className={cn("h-4 font-semibold", clickable && "group-hover:text-primary", selected && "text-primary")}>
            {day.added || ""}
          </span>
          <span className="flex h-7 w-full items-end border-b">
            {day.added > 0 && (
              <span
                className={cn(
                  "block w-full rounded-t-sm transition-colors motion-safe:animate-fade-up",
                  selected ? "bg-primary" : "bg-primary/35 group-hover:bg-primary/60"
                )}
                style={{ height: `${Math.max(14, (day.added / max) * 100)}%`, animationDelay: `${300 + index * 60}ms` }}
              />
            )}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {name}: {text}
      </TooltipContent>
    </Tooltip>
  );
}
