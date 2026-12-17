import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { UserAvatar } from "@/components/UserAvatar";
import { cn } from "@/lib/utils";
import { toIsoDate } from "@/lib/dates";
import { WEEKDAYS, isoWeekdayOf } from "@/lib/work-capacity";
import { formatMinutes } from "@/lib/work-time";
import { fetchManagerHours, hoursByPerson, sprintHours, type HourCell, type HourRow, type ManagerSprint } from "@/lib/manager";

const hours = (minutes: number) => (minutes ? formatMinutes(minutes) : "0h");
const dayLabel = (d: string) => `${WEEKDAYS[isoWeekdayOf(d) - 1].short} ${d.slice(8)}/${d.slice(5, 7)}`;

/** Medido em cima, informado embaixo: dois números que não se somam. */
function Cell({ cell, strong }: { cell?: HourCell; strong?: boolean }) {
  if (!cell || (!cell.measured && !cell.informed && !cell.done)) return <span className="text-muted-foreground/50">-</span>;
  return (
    <span className="inline-flex flex-col items-end gap-0.5 whitespace-nowrap">
      {cell.measured > 0 && <span className={strong ? "font-bold" : "font-medium"}>{formatMinutes(cell.measured)}</span>}
      {cell.informed > 0 && (
        <span className={cn("inline-flex items-center gap-1 text-xs", cell.over && !strong ? "text-warning" : "text-muted-foreground")}>
          {cell.over && !strong && <AlertTriangle className="h-3 w-3" aria-label="Acima da jornada do dia" />}
          {formatMinutes(cell.informed)} inf.
        </span>
      )}
      {!cell.measured && !cell.informed && <span className="text-xs text-muted-foreground">sem tempo</span>}
    </span>
  );
}

function PersonRow({ row, days, team }: { row: HourRow; days: string[]; team?: boolean }) {
  return (
    <tr className={cn("border-t", team && "bg-secondary font-medium")}>
      <th scope="row" className={cn("sticky left-0 z-10 px-5 py-2.5 text-left font-medium sm:px-6", team ? "bg-secondary" : "bg-card")}>
        <span className="flex items-center gap-2">
          {!team && <UserAvatar profile={{ email: null, display_name: row.name, avatar_url: row.avatar_url }} className="hidden h-6 w-6 sm:flex" />}
          <span className="max-w-[7rem] truncate sm:max-w-[11rem]">{row.name}</span>
        </span>
      </th>
      <td className="px-3 py-2.5 text-right tabular-nums">{row.total.done}</td>
      <td className="px-3 py-2.5 text-right tabular-nums">
        <Cell cell={row.total} strong />
      </td>
      {days.map((d) => (
        <td key={d} className="px-3 py-2.5 text-right tabular-nums">
          <Cell cell={row.days[d]} />
        </td>
      ))}
    </tr>
  );
}

/**
 * Uma linha discreta que abre as horas da sprint: os totais e, por pessoa e por dia, o que o
 * relógio mediu e o que foi informado.
 */
export function HoursCard({ sprint }: { sprint: ManagerSprint }) {
  const { data, isError } = useQuery({
    queryKey: ["manager-hours", sprint.id],
    queryFn: () => fetchManagerHours(sprint.id),
    refetchInterval: 60_000,
    meta: { silent: true },
  });
  const h = sprintHours(sprint);
  const table = data?.length ? hoursByPerson(data, sprint, toIsoDate(new Date())) : null;
  const measured = table?.team.total.measured ?? 0;
  // Sem as horas por pessoa (banco antigo ou falha), vale a soma das atividades, como antes.
  const informed = data ? (table?.team.total.informed ?? 0) : h.spent;
  const max = Math.max(h.available, h.estimated, measured, informed, 1);
  const share = (minutes: number) => (h.available ? Math.min(100, (minutes / h.available) * 100) : 0);
  const rows = [
    { label: "Medidas", minutes: measured, bar: "bg-primary", note: measured ? "Pelo relógio, sem contar em dobro o que foi feito junto" : "O relógio ainda não mediu nada" },
    { label: "Informadas", minutes: informed, bar: "bg-primary/40", note: "Digitadas por alguém ou vindas da integração" },
    { label: "Disponíveis", minutes: h.available, bar: "bg-muted-foreground/40", note: `Jornada de ${h.people} ${h.chosen ? (h.people === 1 ? "participante" : "participantes") : h.people === 1 ? "pessoa" : "pessoas"} nos dias úteis` },
    {
      label: "Estimadas",
      minutes: h.estimated,
      bar: "bg-info",
      note: h.withEstimate ? `${h.withEstimate} de ${h.planned} planejadas têm estimativa` : "Nenhuma planejada tem estimativa",
    },
  ];

  return (
    <Card className="overflow-hidden">
      <Collapsible>
        <CollapsibleTrigger className="group flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-5 py-4 text-left transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-nowrap sm:px-6">
          <Clock className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
          <span className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">
            <span className="mr-1.5 text-xl font-bold text-foreground">{hours(measured)}</span>
            medidas
            <span className="ml-3 mr-1.5 text-xl font-bold text-foreground">{hours(informed)}</span>
            informadas
          </span>
          <span aria-hidden className="order-last flex w-full flex-col gap-1 sm:order-none sm:w-auto sm:flex-1">
            <span className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-500 motion-safe:animate-reveal" style={{ width: `${share(measured)}%` }} />
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <span className="block h-full rounded-full bg-primary/40 transition-[width] duration-500 motion-safe:animate-reveal" style={{ width: `${share(informed)}%` }} />
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground group-hover:text-primary">
            <span className="hidden sm:inline">Por pessoa e dia</span>
            <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="grid gap-5 border-t p-5 sm:grid-cols-2 sm:gap-8 sm:px-6 lg:grid-cols-4">
            {rows.map((r) => (
              <div key={r.label}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-xl font-bold">{hours(r.minutes)}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className={cn("h-full rounded-full transition-[width] duration-500 motion-safe:animate-reveal", r.bar)}
                    style={{ width: `${(r.minutes / max) * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{r.note}</p>
              </div>
            ))}
          </div>

          {table && (
            <div className="overflow-x-auto border-t">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="sticky left-0 z-10 bg-card px-5 py-2.5 text-left font-medium sm:px-6">Pessoa</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Concluídas</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Na sprint</th>
                    {table.days.map((d) => (
                      <th key={d} scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">{dayLabel(d)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.people.map((p) => (
                    <PersonRow key={p.id} row={p} days={table.days} />
                  ))}
                  <PersonRow row={table.team} days={table.days} team />
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t px-5 py-3 text-xs text-muted-foreground sm:px-6">
            {isError
              ? "Não foi possível carregar as horas por pessoa."
              : "Em destaque, o medido pelo relógio; \"inf.\" é o informado, no dia da entrega. O triângulo marca o dia acima da jornada da pessoa."}
            {h.doneWithoutTime > 0 && ` ${h.doneWithoutTime} de ${h.done} concluídas estão sem tempo.`}
          </p>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
