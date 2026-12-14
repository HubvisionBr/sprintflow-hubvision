import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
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
import { notifyError } from "@/lib/errors";
import { addDaysIso, findOverlap, movePlanningWeek, planningLabel, planningLength, upcomingWeeks, type Planning } from "@/lib/planning";
import { cn } from "@/lib/utils";

/**
 * Trocar a semana do planning em preparação (mantém a duração e leva os feriados junto).
 * As atividades, a transcrição e a pauta ficam.
 */
export function ChangeWeekDialog({
  planning,
  plannings,
  open,
  onOpenChange,
}: {
  planning: Planning;
  plannings: Planning[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const weeks = useMemo(() => upcomingWeeks(), []);
  // Duração atual (em dias, além do início): a nova data de início leva o mesmo tamanho.
  const extra = planningLength(planning.week_start, planning.week_end) - 1;
  const endOf = (start: string) => addDaysIso(start, extra);
  const taken = useMemo(
    () => new Set(weeks.filter((w) => findOverlap(plannings, w.start, addDaysIso(w.start, extra), planning.id)).map((w) => w.start)),
    [plannings, planning.id, weeks, extra]
  );
  const [week, setWeek] = useState("");

  useEffect(() => {
    if (open) setWeek(weeks.find((w) => !taken.has(w.start) && w.start !== planning.week_start)?.start ?? "");
  }, [open, weeks, taken, planning.week_start]);

  const move = useMutation({
    mutationFn: () => movePlanningWeek(planning.id, week),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plannings"] });
      queryClient.invalidateQueries({ queryKey: ["planning-drafts", planning.id] });
      toast.success(`Planning passou para ${planningLabel(week, endOf(week))}. As atividades continuam nele.`);
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !move.isPending && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-primary" /> Trocar semana
          </DialogTitle>
          <DialogDescription>
            Agora o planning é de {planningLabel(planning.week_start, planning.week_end)}. As atividades, a transcrição, a pauta e os feriados marcados continuam no
            planning.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {weeks.map((w) => {
            const current = w.start === planning.week_start;
            const used = taken.has(w.start);
            const on = week === w.start;
            return (
              <button
                key={w.start}
                type="button"
                disabled={used || current}
                onClick={() => setWeek(w.start)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on ? "border-primary bg-primary/10" : "bg-card hover:border-primary/50",
                  (used || current) && "cursor-not-allowed opacity-50 hover:border-border"
                )}
              >
                <span className={cn("block text-xs", on ? "text-primary" : "text-muted-foreground")}>{w.hint}</span>
                <span className="block font-semibold tabular-nums">{planningLabel(w.start, endOf(w.start))}</span>
                {current && <span className="block text-xs text-muted-foreground">Semana atual do planning</span>}
                {used && <span className="block text-xs text-muted-foreground">Já tem planning</span>}
              </button>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={move.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => move.mutate()} disabled={!week || move.isPending}>
            {move.isPending ? "Trocando..." : week ? `Passar para ${planningLabel(week, endOf(week))}` : "Escolha a semana"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
