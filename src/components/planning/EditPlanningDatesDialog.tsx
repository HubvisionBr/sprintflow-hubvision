import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarRange } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RangeCalendar } from "@/components/DatePicker";
import { supabase } from "@/integrations/supabase/client";
import { notifyError } from "@/lib/errors";
import { toIsoDate } from "@/lib/dates";
import {
  MAX_PLANNING_DAYS,
  PLANNING_STATUS_LABEL,
  countWorkDays,
  endAfterWeeks,
  findOverlap,
  fitNeighbors,
  planningLabel,
  planningLength,
  setPlanningDates,
  type Planning,
} from "@/lib/planning";

/** Chaves de cache que dependem das datas de um planning (planning, semana do time, minha semana, sprints). */
const DATE_DEPENDENT = /plann|week|sprint/i;

const QUICK_WEEKS = [1, 2, 3];

/**
 * Admin: muda o início e o fim de qualquer planning (em preparação, em andamento ou fechado).
 * Um planning pode durar de 1 dia a 6 semanas. Se as datas cruzarem com outro planning, a tela
 * mostra como o outro fica e ajusta os dois de uma vez ao salvar.
 */
export function EditPlanningDatesDialog({
  planning,
  plannings,
  open,
  onOpenChange,
}: {
  planning: Planning | null;
  plannings: Planning[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  useEffect(() => {
    if (open && planning) {
      setStart(planning.week_start);
      setEnd(planning.week_end);
    }
  }, [open, planning]);

  // A sprint pode ter sido editada por fora: oferece igualar as datas com um clique.
  const { data: sprint } = useQuery({
    queryKey: ["planning-dates-sprint", planning?.sprint_id],
    enabled: open && !!planning?.sprint_id,
    meta: { silent: true },
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sprints")
        .select("start_date, end_date")
        .eq("id", planning!.sprint_id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const save = useMutation({
    mutationFn: (adjust: boolean) => setPlanningDates(planning!.id, start, end, adjust),
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === "string" && DATE_DEPENDENT.test(q.queryKey[0]),
      });
      toast.success(`Datas do planning salvas: ${planningLabel(start, end)}.`);
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  if (!planning) return null;

  const today = toIsoDate(new Date());
  const filled = !!start && !!end;
  const backwards = filled && end < start;
  const tooLong = filled && !backwards && planningLength(start, end) > MAX_PLANNING_DAYS;
  const overlap = filled && !backwards ? findOverlap(plannings, start, end, planning.id) : null;
  const fixes = overlap ? fitNeighbors(plannings, start, end, planning.id) : [];
  const unchanged = start === planning.week_start && end === planning.week_end;
  const daysOff = planning.days_off_dates ?? [];
  const lostDaysOff = filled ? daysOff.filter((d) => d < start || d > end).length : 0;
  const workDays = filled && !backwards ? countWorkDays(start, end, daysOff) : 0;
  const endsBeforeToday = planning.status === "active" && filled && end < today;
  const blocked = !filled || backwards || tooLong || !fixes || unchanged || save.isPending;

  const sprintDiffers =
    !!sprint?.start_date && !!sprint.end_date && (sprint.start_date !== start || sprint.end_date !== end);
  const others = plannings.filter((p) => p.id !== planning.id).map((p) => ({ start: p.week_start, end: p.week_end }));

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-primary" /> Editar datas do planning
          </DialogTitle>
          <DialogDescription>
            Agora: {planningLabel(planning.week_start, planning.week_end)} ({PLANNING_STATUS_LABEL[planning.status]?.toLowerCase() ?? planning.status}).
            Clique no primeiro e no último dia.{planning.sprint_id && " A sprint acompanha as novas datas."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_WEEKS.map((w) => {
            const target = start ? endAfterWeeks(start, w) : "";
            return (
              <Button
                key={w}
                type="button"
                size="sm"
                variant="outline"
                disabled={!start || save.isPending}
                aria-pressed={!!target && target === end}
                className="h-8 rounded-full aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                onClick={() => setEnd(target)}
              >
                {w} {w === 1 ? "semana" : "semanas"}
              </Button>
            );
          })}
          {sprintDiffers && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full border-primary/40 text-primary"
              disabled={save.isPending}
              onClick={() => {
                setStart(sprint.start_date!);
                setEnd(sprint.end_date!);
              }}
            >
              Igual à sprint: {planningLabel(sprint.start_date!, sprint.end_date!)}
            </Button>
          )}
        </div>

        <RangeCalendar
          key={planning.id}
          start={start}
          end={end}
          busy={others}
          disabled={save.isPending}
          onChange={(r) => {
            setStart(r.start);
            setEnd(r.end);
          }}
        />

        <div className="space-y-1.5 text-sm">
          {filled && !backwards && (
            <p className="text-muted-foreground">
              <span className="font-medium tabular-nums text-foreground">{planningLabel(start, end)}</span> ·{" "}
              {workDays} {workDays === 1 ? "dia útil" : "dias úteis"}
              {daysOff.length > 0 && " (sem os feriados)"}
            </p>
          )}
          {backwards && <p className="text-destructive">O fim não pode ser antes do início.</p>}
          {tooLong && <p className="text-destructive">Um planning dura no máximo 6 semanas.</p>}
          {overlap && !fixes && (
            <p className="text-destructive">
              O planning de {planningLabel(overlap.week_start, overlap.week_end)} ficaria sem nenhum dia. Mude as datas dele antes.
            </p>
          )}
          {!!fixes?.length && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="font-medium">Um dia só pode estar em um planning. Ao salvar, ajusto também:</p>
              <ul className="mt-1.5 space-y-1">
                {fixes.map((f) => (
                  <li key={f.planning.id} className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <span className="text-muted-foreground">{planningLabel(f.planning.week_start, f.planning.week_end)}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-label="passa a ser" />
                    <span className="font-medium">{planningLabel(f.start, f.end)}</span>
                    <span className="text-muted-foreground">
                      ({PLANNING_STATUS_LABEL[f.planning.status]?.toLowerCase() ?? f.planning.status})
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-xs text-muted-foreground">As atividades de cada um continuam onde estão.</p>
            </div>
          )}
          {endsBeforeToday && (
            <p className="flex items-start gap-1.5 text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Este planning está em andamento e o novo fim fica antes de hoje.
            </p>
          )}
          {lostDaysOff > 0 && (
            <p className="flex items-start gap-1.5 text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {lostDaysOff === 1 ? "1 feriado marcado fica" : `${lostDaysOff} feriados marcados ficam`} fora das novas datas e
              {lostDaysOff === 1 ? " será tirado." : " serão tirados."}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate(!!fixes?.length)} disabled={blocked}>
            {save.isPending ? "Salvando..." : fixes?.length ? "Salvar e ajustar" : "Salvar datas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
