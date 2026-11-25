import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, CalendarClock, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  configProblem,
  nextSendLabel,
  reportMeta,
  type ReportRunSummary,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";
import { RunStatusBadge } from "./ReportRunsTable";
import { dispatchAnchor, reportIcon } from "./dispatch";

/**
 * Resumo do topo da aba: o que sai, quando sai e como foi o último envio, sem precisar
 * ler cada formulário. Clicar leva ao cartão.
 */
export function DispatchOverview({
  settings,
  lastRuns,
}: {
  settings: ReportSettings[];
  lastRuns: Map<string, ReportRunSummary>;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {settings.map((s) => {
        const type = s.report_type as ReportType;
        const Icon = reportIcon[type] ?? Users;
        const next = s.enabled ? nextSendLabel(s.weekdays, s.send_hour) : null;
        const problem = s.enabled ? configProblem(s) : null;
        const last = lastRuns.get(s.report_type);
        return (
          <button
            key={s.report_type}
            type="button"
            onClick={() =>
              document.getElementById(dispatchAnchor(s.report_type))?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
            className={cn(
              "group flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              problem ? "border-destructive/40" : "border-border"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <Icon className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">{reportMeta[type]?.title ?? s.report_type}</span>
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
                  s.enabled ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", s.enabled ? "bg-success" : "bg-muted-foreground/60")} />
                {s.enabled ? "Ligado" : "Desligado"}
              </span>
            </div>

            {problem ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {problem}
              </p>
            ) : (
              <p className={cn("flex items-center gap-1.5 text-sm", s.enabled ? "text-foreground" : "text-muted-foreground")}>
                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {next ? <>Próximo: <span className="font-medium">{next}</span></> : "Sem envio automático"}
              </p>
            )}

            <p className="flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground">
              {last ? (
                <>
                  Último: <RunStatusBadge status={last.status} />
                  {formatDistanceToNow(new Date(last.created_at), { addSuffix: true, locale: ptBR })}
                </>
              ) : (
                "Nenhum envio ainda"
              )}
            </p>
          </button>
        );
      })}
    </div>
  );
}
