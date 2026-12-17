import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/DatePicker";
import { DaysOffPicker } from "@/components/planning/DaysOffPicker";
import { ParticipantsPicker } from "@/components/planning/ParticipantsPicker";
import { useProfiles } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  MAX_PLANNING_DAYS,
  addDaysIso,
  countWorkDays,
  findOverlap,
  planningLabel,
  planningLength,
  setPlanningParticipants,
  startPlanning,
  suggestedParticipants,
  supportsParticipants,
  toggleDate,
  upcomingWeeks,
  type Planning,
} from "@/lib/planning";
import { cn } from "@/lib/utils";

/**
 * Começar o planning: escolher a semana (ou as datas de início e fim, para um planning de
 * mais ou menos de uma semana) e marcar feriados / dias sem trabalho.
 */
export function StartPlanningCard({ plannings }: { plannings: Planning[] }) {
  const queryClient = useQueryClient();
  const weeks = useMemo(() => upcomingWeeks(), []);
  // Semana ocupada = algum dia de segunda a sexta já está em outro planning.
  const taken = useMemo(
    () => new Set(weeks.filter((w) => findOverlap(plannings, w.start, addDaysIso(w.start, 4))).map((w) => w.start)),
    [plannings, weeks]
  );
  // Padrão: na segunda, a semana atual (reunião do dia); nos outros dias, a próxima.
  // (Da quarta em diante a semana atual nem aparece: weeks[0] já é a próxima.)
  const preferred = new Date().getDay() === 1 ? weeks[0].start : (weeks.find((w) => w.hint === "Próxima semana") ?? weeks[0]).start;
  const firstFree = !taken.has(preferred) ? preferred : (weeks.find((w) => !taken.has(w.start))?.start ?? "");
  const [week, setWeek] = useState(firstFree);
  const [end, setEnd] = useState(firstFree ? addDaysIso(firstFree, 4) : "");
  const [daysOff, setDaysOff] = useState<string[]>([]);

  useEffect(() => {
    if (!week) {
      setWeek(firstFree);
      setEnd(firstFree ? addDaysIso(firstFree, 4) : "");
    }
  }, [firstFree, week]);

  const pickWeek = (s: string) => {
    setWeek(s);
    setEnd(addDaysIso(s, 4));
    setDaysOff([]);
  };

  const backwards = !!week && !!end && end < week;
  const tooLong = !!week && !!end && !backwards && planningLength(week, end) > MAX_PLANNING_DAYS;
  const overlap = week && end && !backwards ? findOverlap(plannings, week, end) : null;
  const invalid = !week || !end || backwards || tooLong || !!overlap;
  const offInRange = daysOff.filter((d) => d >= week && d <= end);

  // Participantes: já vem com os do planning anterior. Sem a migration, o passo não aparece.
  const { data: profiles = [] } = useProfiles();
  const withPeople = supportsParticipants(plannings[0]);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const suggested = useMemo(() => suggestedParticipants(plannings, profiles, week || undefined), [plannings, profiles, week]);
  const people = chosen ?? suggested;

  const start = useMutation({
    mutationFn: async () => {
      const id = await startPlanning(week, end, offInRange);
      if (!withPeople) return;
      // O planning já existe: se só os participantes falharem, avisa e dá para escolher na tela dele.
      await setPlanningParticipants(id, people).catch((e) => notifyError(e, "O planning começou, mas os participantes não foram gravados. Escolha de novo."));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plannings"] });
      toast.success("Planning iniciado. Agora monte as atividades da semana.");
    },
    onError: (e) => notifyError(e),
  });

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
                onClick={() => pickWeek(w.start)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on && end === addDaysIso(w.start, 4) ? "border-primary bg-primary/10" : "bg-card hover:border-primary/50",
                  used && "cursor-not-allowed opacity-50 hover:border-border"
                )}
              >
                <span className={cn("block text-xs", on && end === addDaysIso(w.start, 4) ? "text-primary" : "text-muted-foreground")}>
                  {w.hint}
                </span>
                <span className="block font-semibold tabular-nums">{w.label}</span>
                {used && <span className="block text-xs text-muted-foreground">Já tem planning</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">
          Datas <span className="font-normal text-muted-foreground">(para um planning de mais ou menos de uma semana)</span>
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <div className="space-y-1.5">
            <Label htmlFor="start-planning-start" className="text-xs text-muted-foreground">
              Início
            </Label>
            <DatePicker id="start-planning-start" value={week} onChange={setWeek} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="start-planning-end" className="text-xs text-muted-foreground">
              Fim
            </Label>
            <DatePicker id="start-planning-end" value={end} onChange={setEnd} />
          </div>
        </div>
        {!invalid && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium tabular-nums text-foreground">{planningLabel(week, end)}</span> · {countWorkDays(week, end, offInRange)}{" "}
            dias úteis
          </p>
        )}
        {backwards && <p className="text-xs text-destructive">O fim não pode ser antes do início.</p>}
        {tooLong && <p className="text-xs text-destructive">Um planning dura no máximo 6 semanas.</p>}
        {overlap && (
          <p className="text-xs text-destructive">
            Essas datas cruzam com o planning de {planningLabel(overlap.week_start, overlap.week_end)}. Um dia só pode estar em um planning.
          </p>
        )}
      </div>

      {!invalid && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Feriados ou dias sem trabalho <span className="font-normal text-muted-foreground">(opcional)</span>
          </p>
          <DaysOffPicker start={week} end={end} value={offInRange} onToggle={(d) => setDaysOff((prev) => toggleDate(prev, d))} />
          <p className="text-xs text-muted-foreground">Os dias marcados saem das horas disponíveis de todo mundo neste planning.</p>
        </div>
      )}

      {withPeople && !invalid && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Participantes <span className="font-normal text-muted-foreground">(as atividades vão só para eles)</span>
          </p>
          <ParticipantsPicker
            profiles={profiles}
            period={{ week_start: week, week_end: end, days_off_dates: offInRange }}
            value={people}
            onChange={setChosen}
          />
        </div>
      )}

      <div className="flex justify-end">
        <Button onClick={() => start.mutate()} disabled={invalid || (withPeople && !people.length) || start.isPending}>
          <PlayCircle className="mr-1.5 h-4 w-4" />
          {start.isPending ? "Iniciando..." : "Iniciar planning"}
        </Button>
      </div>
    </Card>
  );
}
