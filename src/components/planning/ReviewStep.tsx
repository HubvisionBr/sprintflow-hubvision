import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, SlidersHorizontal, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UserAvatar } from "@/components/UserAvatar";
import { DraftRow } from "@/components/planning/DraftRow";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  LOAD_BAR_CLASS,
  LOAD_TEXT_CLASS,
  computeLoads,
  isIncluded,
  setCapacityAdjustment,
  type PersonLoad,
  type PlanningDraft,
} from "@/lib/planning";
import { cn } from "@/lib/utils";
import { parseDailyInput, weeklyCapacityMinutes, DEFAULT_CAPACITY } from "@/lib/work-capacity";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

const hours = (m: number) => (m ? formatMinutes(m) : "0h");

/** Etapa "Revisão por pessoa": uma coluna por pessoa com a carga da semana. */
export function ReviewStep({
  data,
  onEdit,
  onNewFor,
}: {
  data: PlanningData;
  onEdit: (d: PlanningDraft) => void;
  onNewFor: (userId: string | null) => void;
}) {
  const included = useMemo(() => data.drafts.filter(isIncluded), [data.drafts]);
  const adjustments = useMemo(
    () => new Map(data.adjustments.map((a) => [a.user_id, a.available_minutes])),
    [data.adjustments]
  );
  const loads = useMemo(
    () =>
      computeLoads(included, data.capacities, data.planning.days_off, adjustments).sort((a, b) =>
        profileLabel(data.profileIndex.get(a.userId)).localeCompare(profileLabel(data.profileIndex.get(b.userId)), "pt-BR")
      ),
    [included, data.capacities, data.planning.days_off, adjustments, data.profileIndex]
  );
  const unassigned = included.filter((d) => !d.assignee_id);

  // Quem participa de algum projeto e ficou sem nada na semana.
  const idle = useMemo(() => {
    const busy = new Set(loads.map((l) => l.userId));
    const ids = new Set<string>();
    for (const p of data.plannableProjects) for (const id of data.membersByProject.get(p.id) ?? []) ids.add(id);
    return [...ids]
      .filter((id) => !busy.has(id))
      .map((id) => data.profileIndex.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p && (p as { is_active?: boolean }).is_active !== false)
      .sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR"));
  }, [loads, data.plannableProjects, data.membersByProject, data.profileIndex]);

  if (!included.length) {
    return (
      <Card className="p-10 text-center text-sm text-muted-foreground">
        Ainda não há atividades nesta semana. Crie ou puxe atividades na etapa anterior.
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {idle.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>Sem atividade nesta semana:</span>
          {idle.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onNewFor(p.id)}
              title="Criar atividade para esta pessoa"
              className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              <UserPlus className="h-3 w-3" /> {profileLabel(p)}
            </button>
          ))}
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {unassigned.length > 0 && (
          <Card className="overflow-hidden border-warning/40">
            <div className="flex items-center gap-2 border-b bg-warning/10 px-3 py-2.5">
              <AlertCircle className="h-4 w-4 text-warning" />
              <span className="text-sm font-semibold">Responsável a definir</span>
              <span className="ml-auto rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-warning">{unassigned.length}</span>
            </div>
            <div className="max-h-96 divide-y overflow-y-auto">
              {unassigned.map((d) => (
                <DraftRow key={d.id} draft={d} data={data} compact onEdit={onEdit} />
              ))}
            </div>
          </Card>
        )}

        {loads.map((l) => (
          <PersonColumn key={l.userId} load={l} data={data} drafts={included.filter((d) => d.assignee_id === l.userId)} onEdit={onEdit} />
        ))}
      </div>
    </div>
  );
}

function PersonColumn({
  load,
  data,
  drafts,
  onEdit,
}: {
  load: PersonLoad;
  data: PlanningData;
  drafts: PlanningDraft[];
  onEdit: (d: PlanningDraft) => void;
}) {
  const person = data.profileIndex.get(load.userId);
  const width = load.available > 0 ? Math.min(100, (load.minutes / load.available) * 100) : load.minutes > 0 ? 100 : 0;
  return (
    <Card className={cn("flex flex-col overflow-hidden", load.tone === "over" && "border-destructive/40")}>
      <div className="space-y-2 border-b px-3 py-2.5">
        <div className="flex items-center gap-2">
          <UserAvatar profile={person} className="h-7 w-7" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{profileLabel(person)}</span>
          <CapacityPopover load={load} data={data} />
        </div>
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full transition-all", LOAD_BAR_CLASS[load.tone])} style={{ width: `${width}%` }} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs">
            <span className={cn("font-medium tabular-nums", LOAD_TEXT_CLASS[load.tone])}>
              {hours(load.minutes)} de {hours(load.available)}
              {load.tone === "over" && " · acima do disponível"}
            </span>
            <span className="text-muted-foreground">
              {load.count} {load.count === 1 ? "atividade" : "atividades"}
            </span>
          </div>
          {load.withoutEstimate > 0 && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {load.withoutEstimate} sem tempo estimado (não entra na conta)
            </p>
          )}
        </div>
      </div>
      <div className="max-h-96 divide-y overflow-y-auto">
        {drafts.map((d) => (
          <DraftRow key={d.id} draft={d} data={data} compact onEdit={onEdit} />
        ))}
      </div>
    </Card>
  );
}

/** Horas desta pessoa só nesta semana (férias, folga). */
function CapacityPopover({ load, data }: { load: PersonLoad; data: PlanningData }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const normal = weeklyCapacityMinutes(data.capacities.get(load.userId) ?? DEFAULT_CAPACITY, data.planning.days_off);
  const minutes = parseDailyInput(value);
  const invalid = minutes == null || minutes < 0 || minutes > 5040;

  const save = useMutation({
    mutationFn: (m: number | null) => setCapacityAdjustment(data.planning.id, load.userId, m),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["planning-capacity"] });
      setOpen(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setValue(String(Math.round((load.available / 60) * 10) / 10).replace(".", ","));
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("h-7 gap-1 px-2 text-xs", load.adjusted ? "text-info" : "text-muted-foreground")}
          title="Horas desta pessoa nesta semana"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {load.adjusted ? "Ajustada" : "Horas"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div>
          <p className="text-sm font-semibold">Horas nesta semana</p>
          <p className="text-xs text-muted-foreground">Normal: {hours(normal)} (jornada menos feriados). Mude só para esta semana.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`cap-${load.userId}`} className="text-xs">
            Horas disponíveis
          </Label>
          <Input id={`cap-${load.userId}`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="h-9" />
          <p className={cn("text-xs", invalid ? "text-destructive" : "text-muted-foreground")}>
            {invalid ? "Digite as horas. Ex: 24 ou 16h30." : `= ${hours(minutes!)}`}
          </p>
        </div>
        <div className="flex justify-between gap-2">
          <Button size="sm" variant="ghost" disabled={!load.adjusted || save.isPending} onClick={() => save.mutate(null)}>
            Voltar ao normal
          </Button>
          <Button size="sm" disabled={invalid || save.isPending} onClick={() => save.mutate(minutes)}>
            Salvar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
