import type { ReactNode } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowRight, Gauge, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { TestingProgressBar } from "@/components/TestingProgressBar";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CountUp } from "@/components/manager/CountUp";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  bucketOf,
  dayProgress,
  managerPlan,
  plannedProgress,
  sprintDays,
  sprintName,
  sprintPace,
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
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * O destaque da tela: as duas barras de avanço, dias e atividades planejadas, uma sob a outra e
 * com o mesmo começo e fim, para comparar o tempo que passou com o que foi feito. Embaixo, as
 * não planejadas, que não entram na barra.
 */
export function SprintOverview({
  sprint,
  today,
  onDay,
  onAdded,
  onUnplanned,
}: {
  sprint: ManagerSprint;
  today: string;
  onDay: (day: string) => void;
  onAdded: (day: string) => void;
  onUnplanned: () => void;
}) {
  const days = sprintDays(sprint, sprint.items, today);
  const time = dayProgress(sprint, today);
  const work = plannedProgress(sprint.items);
  const extra = sprint.items.filter((i) => managerPlan(i) === "unplanned");
  const extraDone = extra.filter((i) => bucketOf(i) === "done").length;
  const extraOpen = extra.length - extraDone;
  const pace = sprintPace(sprint, work, today);
  const { icon: PaceIcon, text: paceText } = PACE[pace.tone];
  const over = sprint.status === "closed" || today > sprint.week_end;
  const open = work.total - work.done;
  const [dayNow, dayLeft] = over
    ? ["", "Encerrada"]
    : today < sprint.week_start
      ? ["", `Começa em ${dayText(sprint.week_start, "dd/MM")}`]
      : [
          `dia ${time.current} de ${time.total}`,
          time.left === 0 ? "Último dia" : `${plural(time.left, "Falta", "Faltam")} ${time.left} ${plural(time.left, "dia", "dias")}`,
        ];

  return (
    <Card className="p-5 shadow-md motion-safe:animate-fade-up sm:p-7">
      <div className="flex flex-col items-center gap-5 md:flex-row md:gap-8 lg:gap-12">
        <ProgressRing percent={work.percent} />

        <div className="w-full min-w-0 flex-1">
          <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
            {sprintName(sprint)} {pace.verb}{" "}
            <span className={paceText}>
              {pace.label.toLowerCase()} <PaceIcon className="inline h-6 w-6 align-[-0.1em] sm:h-7 sm:w-7" aria-hidden />
            </span>
          </h2>
          {sprint.goal && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{sprint.goal}</p>}

          <div className="mt-6 space-y-6">
            <BarRow total={time.total} title={plural(time.total, "dia útil", "dias úteis")} now={dayNow} left={dayLeft}>
              <div className="flex gap-1">
                {days.map((d, i) => (
                  <DayCell key={d.date} day={d} index={i} filled={over || d.state !== "future"} onDay={onDay} onAdded={onAdded} />
                ))}
              </div>
            </BarRow>
            <BarRow
              total={work.total}
              title={plural(work.total, "atividade planejada", "atividades planejadas")}
              now={`${work.done} ${plural(work.done, "concluída", "concluídas")}`}
              left={
                !work.total ? "" : !open ? "Tudo pronto" : over ? `${open} ${plural(open, "pendente", "pendentes")}` : `${plural(open, "Falta", "Faltam")} ${open}`
              }
            >
              <div className="h-5 overflow-hidden rounded-md bg-secondary">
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
          </div>
        </div>
      </div>

      {extra.length > 0 && (
        <button
          type="button"
          onClick={onUnplanned}
          className="group mt-6 flex w-full items-center gap-3 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-4 py-3 text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
        >
          <span className="text-3xl font-bold leading-none tabular-nums text-primary">
            <CountUp value={extra.length} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <span className="font-semibold">{plural(extra.length, "não planejada entrou depois", "não planejadas entraram depois")}</span>
            <span className="text-sm text-muted-foreground">
              {extraDone} {plural(extraDone, "concluída", "concluídas")}
              {extraOpen > 0 && `, ${over ? "" : `${plural(extraOpen, "falta", "faltam")} `}${extraOpen}${over ? ` ${plural(extraOpen, "pendente", "pendentes")}` : ""}`}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
        </button>
      )}
    </Card>
  );
}

function ProgressRing({ percent }: { percent: number }) {
  return (
    <div className="relative h-32 w-32 shrink-0 md:h-44 md:w-44 lg:h-52 lg:w-52">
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
        <span className="text-4xl font-bold leading-none tracking-tight tabular-nums md:text-5xl">
          <CountUp value={percent} format={(n) => `${n}%`} />
        </span>
        <span className="mt-1 text-xs text-muted-foreground md:mt-1.5 md:text-sm">concluído</span>
      </div>
    </div>
  );
}

/** Uma barra de avanço: em cima, o total em destaque, onde está e quanto falta; embaixo, a barra na largura toda. */
function BarRow({
  total,
  title,
  now,
  left,
  children,
}: {
  total: number;
  title: string;
  now: string;
  left: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={[`${total} ${title}`, now, left].filter(Boolean).join(". ")}>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <span className="text-4xl font-bold leading-none tracking-tight tabular-nums sm:text-5xl">
            <CountUp value={total} />
          </span>
          <p className="min-w-0 leading-tight">
            <span className="block text-sm font-semibold sm:text-base">{title}</span>
            {now && <span className="block text-sm tabular-nums text-muted-foreground">{now}</span>}
          </p>
        </div>
        <span className="shrink-0 text-lg font-bold leading-tight tabular-nums text-primary sm:text-xl">{left}</span>
      </div>
      {children}
    </section>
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
  const isToday = day.state === "today";
  const name = `${dayText(day.date, "EEEE, dd/MM")}${isToday ? " (hoje)" : ""}`;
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
              className="group min-w-0 flex-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "block h-5 overflow-hidden rounded-md bg-secondary transition-opacity group-hover:opacity-75",
                  isToday && "motion-safe:animate-today-pulse"
                )}
              >
                {filled && (
                  <span
                    className={cn("block h-full motion-safe:animate-reveal", day.work ? "bg-primary" : "bg-primary/40")}
                    style={{ animationDelay: `${index * 80}ms`, animationDuration: "0.4s" }}
                  />
                )}
              </span>
              <span className={cn("mt-1 block text-xs tabular-nums", isToday ? "font-bold text-primary" : "text-muted-foreground")}>
                {isToday ? "hoje" : dayText(day.date, "dd")}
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
