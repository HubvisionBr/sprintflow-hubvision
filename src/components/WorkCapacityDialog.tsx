import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import {
  DAILY_PRESETS,
  DEFAULT_CAPACITY,
  MAX_DAILY_MINUTES,
  WEEKDAYS,
  formatWorkDays,
  parseDailyInput,
  saveCapacity,
  weeklyCapacityMinutes,
  type WorkCapacity,
} from "@/lib/work-capacity";

const toText = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : String(h);
};

/** Janela do Admin para mudar a jornada de uma pessoa: horas por dia e dias de trabalho. */
export function WorkCapacityDialog({
  person,
  onOpenChange,
}: {
  person: { id: string; label: string; capacity?: WorkCapacity } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [daily, setDaily] = useState("8");
  const [days, setDays] = useState<number[]>(DEFAULT_CAPACITY.work_days);

  useEffect(() => {
    if (!person) return;
    const c = person.capacity ?? DEFAULT_CAPACITY;
    setDaily(toText(c.work_minutes_per_day));
    setDays(c.work_days);
  }, [person]);

  const minutes = parseDailyInput(daily);
  const invalid = minutes === null || minutes < 0 || minutes > MAX_DAILY_MINUTES;
  const weekly = invalid ? 0 : weeklyCapacityMinutes({ work_minutes_per_day: minutes, work_days: days });

  const save = useMutation({
    mutationFn: () => saveCapacity(person!.id, { work_minutes_per_day: minutes!, work_days: [...days].sort((a, b) => a - b) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-capacities"] });
      toast.success("Jornada atualizada.");
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const toggleDay = (iso: number) => setDays((prev) => (prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso]));

  return (
    <Dialog open={!!person} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> Jornada
          </DialogTitle>
          <DialogDescription className="break-words">
            Horas disponíveis de <strong className="text-foreground">{person?.label}</strong>. Usadas na carga da semana no Planning.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="capacity-daily">Horas por dia</Label>
            <div className="flex flex-wrap items-center gap-2">
              {DAILY_PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  size="sm"
                  variant="outline"
                  className={cn("h-9 min-w-14", minutes === p && "border-primary bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary")}
                  onClick={() => setDaily(toText(p))}
                >
                  {formatMinutes(p)}
                </Button>
              ))}
              <Input
                id="capacity-daily"
                className="h-9 w-24"
                inputMode="decimal"
                value={daily}
                onChange={(e) => setDaily(e.target.value)}
                aria-describedby="capacity-daily-help"
              />
            </div>
            <p id="capacity-daily-help" className={cn("text-xs", invalid ? "text-destructive" : "text-muted-foreground")}>
              {invalid ? "Digite as horas, entre 0 e 12. Ex: 8, 7,5 ou 7h30." : `= ${minutes ? formatMinutes(minutes) : "0h"} por dia`}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Dias de trabalho</Label>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((d) => {
                const on = days.includes(d.iso);
                return (
                  <button
                    key={d.iso}
                    type="button"
                    aria-pressed={on}
                    aria-label={d.name}
                    title={d.name}
                    onClick={() => toggleDay(d.iso)}
                    className={cn(
                      "h-9 rounded-md border text-xs font-medium capitalize transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:border-primary/50"
                    )}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{formatWorkDays(days)}</p>
          </div>

          <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-4 py-3">
            <span className="text-sm text-muted-foreground">Total na semana</span>
            <span className="font-display text-xl font-semibold tabular-nums">{formatMinutes(weekly) === "0 min" ? "0h" : formatMinutes(weekly)}</span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button disabled={invalid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
