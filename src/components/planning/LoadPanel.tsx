import { useState } from "react";
import { AlertCircle, ChevronDown, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel } from "@/hooks/useProfiles";
import { LOAD_BAR_CLASS, LOAD_TEXT_CLASS, type PersonLoad } from "@/lib/planning";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

const hours = (m: number) => (m ? formatMinutes(m) : "0h");

/** Filtro da lista pelo painel: uma pessoa, "sem responsável" ou nada. */
export type PersonFilter = string | "none" | null;

/**
 * Carga de cada pessoa na semana, ao lado da lista. Atualiza na hora em que as atividades
 * são distribuídas; clicar numa pessoa mostra só as atividades dela.
 */
export function LoadPanel({
  data,
  loads,
  idle,
  unassigned,
  filter,
  onFilter,
}: {
  data: PlanningData;
  /** Quem tem atividade na semana. */
  loads: PersonLoad[];
  /** Pessoas ativas sem nada na semana (com as horas disponíveis). */
  idle: PersonLoad[];
  unassigned: number;
  filter: PersonFilter;
  onFilter: (f: PersonFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showIdle, setShowIdle] = useState(false);
  const over = loads.filter((l) => l.tone === "over").length;
  // Com participantes escolhidos, as horas do planning são a soma das horas deles.
  const all = data.participants ? [...loads, ...idle] : [];
  const available = all.reduce((s, l) => s + (data.participants?.has(l.userId) ? l.available : 0), 0);
  const planned = all.reduce((s, l) => s + l.minutes, 0);
  const toggle = (f: PersonFilter) => onFilter(filter === f ? null : f);

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 border-b px-3 py-2.5 text-left lg:pointer-events-none"
        aria-expanded={open}
      >
        <Users className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold">Carga da semana</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {loads.length} {loads.length === 1 ? "pessoa" : "pessoas"}
          {over > 0 && <span className="text-destructive"> · {over} acima</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform lg:hidden", open && "rotate-180")} />
      </button>

      <div className={cn(open ? "block" : "hidden", "lg:block")}>
        {data.participants && (
          <p className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
            <span>
              Total de {data.participants.size} {data.participants.size === 1 ? "participante" : "participantes"}
            </span>
            <span className="font-medium tabular-nums text-foreground">
              {hours(planned)} <span className="font-normal text-muted-foreground">de {hours(available)}</span>
            </span>
          </p>
        )}
        <div className="max-h-[60vh] overflow-y-auto p-1.5">
          {unassigned > 0 && (
            <button
              type="button"
              onClick={() => toggle("none")}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted",
                filter === "none" && "bg-warning/10 ring-1 ring-warning/40"
              )}
            >
              <AlertCircle className="h-5 w-5 shrink-0 text-warning" />
              <span className="flex-1 font-medium">Responsável a definir</span>
              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-warning">{unassigned}</span>
            </button>
          )}

          {loads.map((l) => (
            <PersonLine key={l.userId} load={l} data={data} active={filter === l.userId} onClick={() => toggle(l.userId)} />
          ))}

          {loads.length === 0 && unassigned === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground">Ninguém com atividade ainda.</p>
          )}

          {idle.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowIdle((v) => !v)}
                className="mt-1 flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showIdle && "rotate-180")} />
                {showIdle ? "Esconder" : "Ver"} {idle.length} sem atividade
              </button>
              {showIdle && idle.map((l) => <PersonLine key={l.userId} load={l} data={data} active={false} />)}
            </>
          )}
        </div>
        {filter && (
          <p className="border-t px-3 py-2 text-[11px] text-muted-foreground">Mostrando só {filter === "none" ? "as sem responsável" : "as atividades desta pessoa"}. Clique de novo para ver todas.</p>
        )}
      </div>
    </Card>
  );
}

function PersonLine({ load, data, active, onClick }: { load: PersonLoad; data: PlanningData; active: boolean; onClick?: () => void }) {
  const person = data.profileIndex.get(load.userId);
  const width = load.available > 0 ? Math.min(100, (load.minutes / load.available) * 100) : load.minutes > 0 ? 100 : 0;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition-colors",
        onClick && "hover:bg-muted",
        active && "bg-primary/5 ring-1 ring-primary/40"
      )}
    >
      <UserAvatar profile={person} className="h-6 w-6 text-[10px]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate">{profileLabel(person)}</span>
          <span className={cn("shrink-0 text-xs font-medium tabular-nums", LOAD_TEXT_CLASS[load.tone])}>
            {hours(load.minutes)} <span className="font-normal text-muted-foreground">de {hours(load.available)}</span>
          </span>
        </span>
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span className={cn("block h-full rounded-full transition-all", LOAD_BAR_CLASS[load.tone])} style={{ width: `${width}%` }} />
        </span>
        {data.participants && !data.participants.has(load.userId) && <span className="mt-0.5 block text-[11px] text-warning">Fora do planning</span>}
        {load.withoutEstimate > 0 && (
          <span className="mt-0.5 block text-[11px] text-muted-foreground">{load.withoutEstimate} sem tempo</span>
        )}
      </span>
    </Tag>
  );
}
