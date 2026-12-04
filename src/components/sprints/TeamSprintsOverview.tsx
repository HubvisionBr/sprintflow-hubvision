import { useMemo, useState } from "react";
import { format } from "date-fns";
import { AlertTriangle, CalendarClock, CalendarRange, CheckCircle2, Clock, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { CollapsibleSection } from "@/components/sprints/CollapsibleSection";
import { SprintTimeline } from "@/components/sprints/SprintTimeline";
import { OldSprintsReview } from "@/components/sprints/OldSprintsReview";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  PHASE_LABEL,
  conflictsByProject,
  daysSinceEnd,
  splitLateSprints,
  sprintPhase,
  type TeamSprint,
} from "@/lib/team-sprints";

const shortDate = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd/MM") : d);

/**
 * Topo da tela "Sprints da equipe": números do momento e os blocos que abrem e fecham
 * (sobreposições, sprints antigas para revisar, sprints vencidas sem encerrar e a linha do tempo).
 */
export function TeamSprintsOverview({
  openSprints,
  nameOf,
  counts,
  staleMonths,
  isAdmin,
  onOpen,
  onClose,
}: {
  /** Sprints não encerradas. */
  openSprints: TeamSprint[];
  nameOf: Map<string, string>;
  /** Tarefas concluídas / total de cada sprint aberta. */
  counts: Map<string, { done: number; total: number }>;
  /** Prazo vencido há mais destes meses = sprint antiga para revisar. */
  staleMonths: number;
  isAdmin: boolean;
  onOpen: (s: TeamSprint) => void;
  onClose: (s: TeamSprint) => void;
}) {
  const [showLate, setShowLate] = useState(false);

  const byPhase = useMemo(() => {
    const out = { running: [] as TeamSprint[], planned: [] as TeamSprint[] };
    for (const s of openSprints) {
      const p = sprintPhase(s);
      if (p === "running" || p === "planned") out[p].push(s);
    }
    // Vencidas: as recentes ficam no bloco de sempre; as antigas, no bloco de revisão.
    const { recent, stale } = splitLateSprints(openSprints, staleMonths);
    return { ...out, late: recent, stale };
  }, [openSprints, staleMonths]);

  const conflicts = useMemo(() => conflictsByProject(openSprints), [openSprints]);
  const conflictIds = useMemo(() => new Set(conflicts.flatMap((c) => c.sprints.map((s) => s.id))), [conflicts]);
  // "Incluir vencidas" traz só as recentes: as antigas esticariam a linha do tempo por meses.
  const timelineSprints = showLate
    ? [...byPhase.running, ...byPhase.planned, ...byPhase.late]
    : [...byPhase.running, ...byPhase.planned];

  const kpis = [
    { label: PHASE_LABEL.running, value: byPhase.running.length, icon: PlayCircle, cls: "text-primary" },
    { label: "Planejadas", value: byPhase.planned.length, icon: CalendarClock, cls: "text-info" },
    { label: "Prazo vencido", value: byPhase.late.length + byPhase.stale.length, icon: Clock, cls: byPhase.late.length + byPhase.stale.length ? "text-warning" : "text-muted-foreground" },
    { label: "Sobreposições", value: conflicts.length, icon: AlertTriangle, cls: conflicts.length ? "text-destructive" : "text-muted-foreground" },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="flex items-center gap-3 bg-card px-4 py-3">
            <k.icon className={cn("h-5 w-5 shrink-0", k.cls)} />
            <div className="min-w-0">
              <div className="font-display text-xl font-semibold tabular-nums leading-none">{k.value}</div>
              <div className="mt-1 truncate text-xs text-muted-foreground">{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      {conflicts.length > 0 && (
        <CollapsibleSection
          icon={AlertTriangle}
          tone="danger"
          title="Projetos em mais de uma sprint ao mesmo tempo"
          subtitle="Só sprints em andamento ou planejadas. Clique para ver."
          count={conflicts.length}
        >
          <ul className="space-y-3">
            {conflicts.map((c) => (
              <li key={c.projectId} className="space-y-1.5">
                <p className="text-sm">
                  <strong>{nameOf.get(c.projectId) ?? "Projeto"}</strong>{" "}
                  <span className="text-muted-foreground">está em {c.sprints.length} sprints com datas que se cruzam:</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {c.sprints.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onOpen(s)}
                      className="rounded-md border bg-card px-2 py-1 text-xs transition-colors hover:border-primary/50 hover:text-primary"
                    >
                      <span className="font-medium">{s.title}</span>{" "}
                      <span className="text-muted-foreground">
                        {shortDate(s.start_date)}–{shortDate(s.end_date)}
                      </span>
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      )}

      {byPhase.stale.length > 0 && (
        <OldSprintsReview
          sprints={byPhase.stale}
          counts={counts}
          months={staleMonths}
          isAdmin={isAdmin}
          nameOf={nameOf}
          onOpen={onOpen}
        />
      )}

      {byPhase.late.length > 0 && (
        <CollapsibleSection
          icon={Clock}
          tone="warning"
          title="Sprints com prazo vencido sem encerrar"
          subtitle="Encerre as que já acabaram: as tarefas abertas vão para outra sprint ou para o backlog."
          count={byPhase.late.length}
        >
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
            {byPhase.late.map((s) => {
              const days = daysSinceEnd(s);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <button type="button" onClick={() => onOpen(s)} className="min-w-0 flex-1 truncate text-left font-medium hover:text-primary">
                    {s.title}
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {shortDate(s.start_date)} a {shortDate(s.end_date)} · venceu há {days} {days === 1 ? "dia" : "dias"}
                  </span>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onClose(s)}>
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Encerrar
                  </Button>
                </li>
              );
            })}
          </ul>
        </CollapsibleSection>
      )}

      <CollapsibleSection
        icon={CalendarRange}
        title="Linha do tempo"
        subtitle={showLate ? "Em andamento, planejadas e vencidas recentes" : "Sprints em andamento e planejadas"}
        count={timelineSprints.length}
        defaultOpen
        extra={
          byPhase.late.length > 0 ? (
            <Label htmlFor="timeline-late" className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-normal text-muted-foreground">
              <Checkbox id="timeline-late" checked={showLate} onCheckedChange={(v) => setShowLate(v === true)} />
              <span className="hidden sm:inline">Incluir vencidas</span>
            </Label>
          ) : null
        }
      >
        <SprintTimeline sprints={timelineSprints} conflictIds={conflictIds} onOpen={onOpen} />
      </CollapsibleSection>
    </div>
  );
}
