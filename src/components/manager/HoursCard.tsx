import { ChevronDown, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/team-week";
import { sprintHours, type ManagerSprint } from "@/lib/manager";

const hours = (minutes: number) => (minutes ? formatMinutes(minutes) : "0h");

/**
 * Uma linha discreta que abre três números de hora que não se somam: o que o time tem, o que
 * foi previsto e o que foi lançado.
 */
export function HoursCard({ sprint }: { sprint: ManagerSprint }) {
  const h = sprintHours(sprint);
  const max = Math.max(h.available, h.estimated, h.spent, 1);
  const used = h.available ? Math.min(100, (h.spent / h.available) * 100) : 0;
  const rows = [
    {
      label: "Disponíveis",
      minutes: h.available,
      bar: "bg-muted-foreground/40",
      note: `Jornada de ${h.people} ${h.people === 1 ? "pessoa" : "pessoas"} nos dias úteis`,
    },
    {
      label: "Estimadas",
      minutes: h.estimated,
      bar: "bg-info",
      note: h.withEstimate
        ? `${h.withEstimate} de ${h.planned} planejadas têm estimativa`
        : "Nenhuma planejada tem estimativa",
    },
    {
      label: "Trabalhadas",
      minutes: h.spent,
      bar: "bg-primary",
      note: h.spent
        ? `${formatMinutes(h.spentPlanned)} nas planejadas, ${formatMinutes(h.spent - h.spentPlanned)} nas não planejadas`
        : "Nenhum tempo lançado ainda",
    },
  ];

  return (
    <Card>
      <Collapsible>
        <CollapsibleTrigger className="group flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-5 py-4 text-left transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-nowrap sm:px-6">
          <Clock className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
          <span className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">
            <span className="mr-1.5 text-xl font-bold text-foreground">{hours(h.spent)}</span>
            trabalhadas de {hours(h.available)} disponíveis
          </span>
          <span aria-hidden className="order-last h-2 w-full overflow-hidden rounded-full bg-secondary sm:order-none sm:w-auto sm:flex-1">
            <span
              className="block h-full rounded-full bg-primary transition-[width] duration-500 motion-safe:animate-reveal"
              style={{ width: `${used}%` }}
            />
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground group-hover:text-primary">
            <span className="hidden sm:inline">Detalhes</span>
            <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="border-t p-5 sm:px-6">
            <div className="grid gap-5 sm:grid-cols-3 sm:gap-8">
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
            <p className="mt-4 text-xs text-muted-foreground">
              As horas trabalhadas são as informadas nas atividades, ainda não medidas por relógio.
              {h.doneWithoutTime > 0 &&
                ` ${h.doneWithoutTime} de ${h.done} concluídas estão sem tempo, então o total real é maior.`}
            </p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
