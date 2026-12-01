import { useMemo } from "react";
import { addMonths, format, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, parseLocalDate } from "@/lib/utils";
import { PHASE_BAR_CLASS as BAR_CLASS, PHASE_LABEL, sprintPhase, timelineBars, type TeamSprint } from "@/lib/team-sprints";

const shortDate = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd/MM") : d);

/** Linha do tempo das sprints: uma linha por sprint, marcas de mês e a linha de hoje. */
export function SprintTimeline({
  sprints,
  conflictIds,
  onOpen,
}: {
  sprints: TeamSprint[];
  conflictIds: Set<string>;
  onOpen: (s: TeamSprint) => void;
}) {
  const sorted = useMemo(() => [...sprints].sort((a, b) => a.start_date.localeCompare(b.start_date)), [sprints]);
  const timeline = useMemo(() => timelineBars(sorted), [sorted]);

  const { months, todayPos } = useMemo(() => {
    if (!timeline.start || !timeline.end) return { months: [], todayPos: null as number | null };
    const startMs = timeline.start.getTime();
    const span = timeline.end.getTime() - startMs + 86_400_000;
    const pos = (d: Date) => ((d.getTime() - startMs) / span) * 100;
    const ticks: { label: string; left: number }[] = [];
    for (let m = startOfMonth(addMonths(timeline.start, 1)); m <= timeline.end; m = addMonths(m, 1)) {
      ticks.push({ label: format(m, "MMM", { locale: ptBR }), left: pos(m) });
    }
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const p = pos(now);
    return { months: ticks, todayPos: p >= 0 && p <= 100 ? p : null };
  }, [timeline]);

  if (!sorted.length) {
    return <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma sprint para mostrar.</p>;
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-1.5">
        {/* Régua: meses e hoje */}
        <div className="grid grid-cols-[minmax(0,8rem)_1fr] gap-3 sm:grid-cols-[minmax(0,11rem)_1fr]">
          <span className="text-[11px] text-muted-foreground">
            {timeline.start && format(timeline.start, "dd MMM", { locale: ptBR })}
          </span>
          <div className="relative h-4 text-[11px] capitalize text-muted-foreground">
            {months.map((m) => (
              <span key={m.label + m.left} className="absolute -translate-x-1/2" style={{ left: `${m.left}%` }}>
                {m.label}
              </span>
            ))}
            {todayPos !== null && (
              <span
                className="absolute -translate-x-1/2 rounded-full bg-foreground px-1.5 text-[10px] font-semibold normal-case text-background"
                style={{ left: `${todayPos}%` }}
              >
                hoje
              </span>
            )}
          </div>
        </div>

        <div className="max-h-[22rem] space-y-1.5 overflow-y-auto pr-1">
          {timeline.bars.map(({ sprint: s, left, width }) => {
            const phase = sprintPhase(s);
            const label = `${shortDate(s.start_date)} – ${shortDate(s.end_date)}`;
            return (
              <div key={s.id} className="grid grid-cols-[minmax(0,8rem)_1fr] items-center gap-3 sm:grid-cols-[minmax(0,11rem)_1fr]">
                <button
                  type="button"
                  onClick={() => onOpen(s)}
                  className="truncate text-left text-sm hover:text-primary"
                  title={s.title}
                >
                  {s.title}
                </button>
                <div className="relative h-6 rounded-md bg-muted/50">
                  {months.map((m) => (
                    <span key={m.label + m.left} className="absolute inset-y-0 w-px bg-border" style={{ left: `${m.left}%` }} aria-hidden />
                  ))}
                  {todayPos !== null && (
                    <span className="absolute inset-y-0 w-0.5 bg-foreground/50" style={{ left: `${todayPos}%` }} aria-hidden />
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onOpen(s)}
                        className={cn(
                          "absolute inset-y-1 flex min-w-[6px] items-center overflow-hidden rounded px-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-85",
                          BAR_CLASS[phase],
                          conflictIds.has(s.id) && "ring-2 ring-destructive ring-offset-1 ring-offset-card"
                        )}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        aria-label={`${s.title}: ${label}`}
                      >
                        {width >= 9 && <span className="truncate">{label}</span>}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="font-medium">{s.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {label} · {PHASE_LABEL[phase]}
                        {conflictIds.has(s.id) && " · projeto em outra sprint"}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </TooltipProvider>
  );
}
