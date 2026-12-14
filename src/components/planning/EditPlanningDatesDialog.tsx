import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarRange } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/DatePicker";
import { notifyError } from "@/lib/errors";
import { toIsoDate } from "@/lib/dates";
import {
  MAX_PLANNING_DAYS,
  PLANNING_STATUS_LABEL,
  countWorkDays,
  findOverlap,
  planningLabel,
  planningLength,
  setPlanningDates,
  type Planning,
} from "@/lib/planning";

/** Chaves de cache que dependem das datas de um planning (planning, semana do time, minha semana, sprints). */
const DATE_DEPENDENT = /plann|week|sprint/i;

/**
 * Admin: muda o início e o fim de qualquer planning (em preparação, em andamento ou fechado).
 * Um planning pode durar de 1 dia a 6 semanas, sem cobrir os dias de outro.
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

  const save = useMutation({
    mutationFn: () => setPlanningDates(planning!.id, start, end),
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
  const unchanged = start === planning.week_start && end === planning.week_end;
  const daysOff = planning.days_off_dates ?? [];
  const lostDaysOff = filled ? daysOff.filter((d) => d < start || d > end).length : 0;
  const workDays = filled && !backwards ? countWorkDays(start, end, daysOff) : 0;
  const endsBeforeToday = planning.status === "active" && filled && end < today;
  const blocked = !filled || backwards || tooLong || !!overlap || unchanged || save.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-primary" /> Editar datas do planning
          </DialogTitle>
          <DialogDescription>
            Hoje: {planningLabel(planning.week_start, planning.week_end)} ({PLANNING_STATUS_LABEL[planning.status]?.toLowerCase() ?? planning.status}).
            O planning pode durar mais de uma semana ou ser encurtado (até 6 semanas).
            {planning.sprint_id && " A sprint da semana acompanha as novas datas."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="planning-start">Início</Label>
            <DatePicker id="planning-start" value={start} onChange={setStart} disabled={save.isPending} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="planning-end">Fim</Label>
            <DatePicker id="planning-end" value={end} onChange={setEnd} disabled={save.isPending} />
          </div>
        </div>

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
          {overlap && (
            <p className="text-destructive">
              Essas datas cruzam com o planning de {planningLabel(overlap.week_start, overlap.week_end)} (
              {PLANNING_STATUS_LABEL[overlap.status]?.toLowerCase() ?? overlap.status}). Um dia só pode estar em um planning.
            </p>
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
          <Button onClick={() => save.mutate()} disabled={blocked}>
            {save.isPending ? "Salvando..." : "Salvar datas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
