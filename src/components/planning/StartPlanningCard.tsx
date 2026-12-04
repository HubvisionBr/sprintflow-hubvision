import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notifyError } from "@/lib/errors";
import { startPlanning, upcomingWeeks, workWeekDays, type Planning } from "@/lib/planning";
import { cn } from "@/lib/utils";

/** Começar o planning: escolher a semana e marcar feriados / dias sem trabalho. */
export function StartPlanningCard({ plannings }: { plannings: Planning[] }) {
  const queryClient = useQueryClient();
  const taken = useMemo(() => new Set(plannings.map((p) => p.week_start)), [plannings]);
  const weeks = useMemo(() => upcomingWeeks(), []);
  // Padrão: na segunda, a semana atual (reunião do dia); nos outros dias, a próxima.
  // (Da quarta em diante a semana atual nem aparece: weeks[0] já é a próxima.)
  const preferred = new Date().getDay() === 1 ? weeks[0].start : (weeks.find((w) => w.hint === "Próxima semana") ?? weeks[0]).start;
  const firstFree = !taken.has(preferred) ? preferred : (weeks.find((w) => !taken.has(w.start))?.start ?? "");
  const [week, setWeek] = useState(firstFree);
  const [daysOff, setDaysOff] = useState<number[]>([]);

  useEffect(() => {
    if (!week || taken.has(week)) setWeek(firstFree);
  }, [firstFree, taken, week]);

  const start = useMutation({
    mutationFn: () => startPlanning(week, daysOff),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plannings"] });
      toast.success("Planning iniciado. Agora monte as atividades da semana.");
    },
    onError: (e) => notifyError(e),
  });

  const toggle = (iso: number) => setDaysOff((prev) => (prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso]));

  return (
    <Card className="space-y-5 p-4 md:p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-primary/10 p-2">
          <CalendarPlus className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-display text-lg font-semibold">Iniciar planning</h2>
          <p className="text-sm text-muted-foreground">
            Escolha a semana. Tudo fica salvo enquanto você monta; só vira tarefa quando você finalizar.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Semana</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {weeks.map((w) => {
            const used = taken.has(w.start);
            const on = week === w.start;
            return (
              <button
                key={w.start}
                type="button"
                disabled={used}
                onClick={() => {
                  setWeek(w.start);
                  setDaysOff([]);
                }}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on ? "border-primary bg-primary/10" : "bg-card hover:border-primary/50",
                  used && "cursor-not-allowed opacity-50 hover:border-border"
                )}
              >
                <span className={cn("block text-xs", on ? "text-primary" : "text-muted-foreground")}>{w.hint}</span>
                <span className="block font-semibold tabular-nums">{w.label}</span>
                {used && <span className="block text-xs text-muted-foreground">Já tem planning</span>}
              </button>
            );
          })}
        </div>
      </div>

      {week && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Feriados ou dias sem trabalho <span className="font-normal text-muted-foreground">(opcional)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {workWeekDays(week).map((d) => {
              const off = daysOff.includes(d.iso);
              return (
                <button
                  key={d.iso}
                  type="button"
                  aria-pressed={off}
                  onClick={() => toggle(d.iso)}
                  className={cn(
                    "min-w-16 rounded-md border px-3 py-1.5 text-center text-xs transition-colors",
                    off ? "border-destructive/40 bg-destructive/10 text-destructive" : "bg-card hover:border-primary/50"
                  )}
                >
                  <span className="block font-semibold">{d.name}</span>
                  <span className={cn("block", off ? "line-through" : "text-muted-foreground")}>{d.date}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">Os dias marcados saem das horas disponíveis de todo mundo nesta semana.</p>
        </div>
      )}

      <div className="flex justify-end">
        <Button onClick={() => start.mutate()} disabled={!week || start.isPending}>
          <PlayCircle className="mr-1.5 h-4 w-4" />
          {start.isPending ? "Iniciando..." : "Iniciar planning"}
        </Button>
      </div>
    </Card>
  );
}
