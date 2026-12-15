import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchNoticeLog } from "@/lib/notification-email";
import { fetchOwnerReportRuns, type OwnerReportRun } from "@/lib/project-owner-reports";
import {
  fetchReportRuns,
  formatWhatsapp,
  reportMeta,
  reportOrder,
  type ReportRunSummary,
  type ReportType,
} from "@/lib/team-reports";
import { cn } from "@/lib/utils";

const FIRST = 5;
const MORE = 10;

type Filter = "reports" | ReportType | "owners" | "notices";

type Row = {
  id: string;
  at: string;
  title: string;
  target: string;
  status: string;
  test?: boolean;
  error: string | null;
  open?: () => void;
};

const bad = "bg-destructive/15 text-destructive";
const neutral = "bg-muted text-muted-foreground";
const statuses: Record<string, { label: string; className: string }> = {
  sent: { label: "Enviado", className: "bg-success/15 text-success" },
  failed: { label: "Falhou", className: bad },
  skipped: { label: "Pulado", className: neutral },
  sending: { label: "Enviando", className: neutral },
  pending: { label: "Na fila", className: neutral },
  dlq: { label: "Desistiu", className: bad },
  bounced: { label: "Voltou", className: bad },
  complained: { label: "Spam", className: bad },
  suppressed: { label: "Bloqueado", className: "bg-warning/15 text-warning" },
};

/** "Grupo do WhatsApp", "+55 (81) 99794-4762 e mais 2". */
function targetLabel(list: string[]) {
  if (!list.length) return "Sem destino";
  if (list.every((r) => r.endsWith("@g.us"))) return "Grupo do WhatsApp";
  return `${formatWhatsapp(list[0])}${list.length > 1 ? ` e mais ${list.length - 1}` : ""}`;
}

/** Tudo que já saiu, numa lista só. Começa curta; "Mostrar mais" busca os anteriores. */
export function SendHistory({
  onOpenReport,
  onOpenOwner,
}: {
  onOpenReport: (run: ReportRunSummary) => void;
  onOpenOwner: (run: OwnerReportRun) => void;
}) {
  const [filter, setFilter] = useState<Filter>("reports");
  const [limit, setLimit] = useState(FIRST);

  const query = useQuery({
    // "report-runs" na frente: enviar agora atualiza esta lista também.
    queryKey: ["report-runs", "history", filter, limit],
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<{ rows: Row[]; more: boolean }> => {
      // Um a mais que o pedido: é assim que se sabe se ainda há anteriores.
      const want = limit + 1;
      const reports = async (type: ReportType | "all") =>
        (await fetchReportRuns(want, type)).map((run): Row => ({
          id: run.id,
          at: run.created_at,
          title: reportMeta[run.report_type as ReportType]?.title ?? "Mensagem personalizada",
          target: targetLabel(run.recipients),
          status: run.status,
          error: run.error,
          open: () => onOpenReport(run),
        }));
      const owners = async () =>
        (await fetchOwnerReportRuns(want)).map((run): Row => ({
          id: run.id,
          at: run.created_at,
          title: `Resumo para os donos · ${run.project_name}`,
          target: targetLabel(run.recipients),
          status: run.status,
          test: run.trigger === "test",
          error: run.error,
          open: () => onOpenOwner(run),
        }));
      const notices = async () =>
        (await fetchNoticeLog()).map((r, i): Row => ({
          id: `${r.created_at}-${i}`,
          at: r.created_at,
          title: "E-mail dos avisos",
          target: r.recipient_email,
          status: r.status,
          error: r.error_message,
        }));
      const rows =
        filter === "reports"
          ? (await Promise.all([reports("all"), owners()])).flat()
          : await (filter === "owners" ? owners() : filter === "notices" ? notices() : reports(filter));
      rows.sort((a, b) => b.at.localeCompare(a.at));
      return { rows: rows.slice(0, limit), more: rows.length > limit };
    },
  });

  const rows = query.data?.rows ?? [];

  return (
    <section aria-labelledby="disparos-historico" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="disparos-historico" className="font-display text-lg font-semibold tracking-tight">
          Últimos envios
        </h2>
        <Select
          value={filter}
          onValueChange={(v) => {
            setFilter(v as Filter);
            setLimit(FIRST);
          }}
        >
          <SelectTrigger className="h-9 w-[210px]" aria-label="Filtrar os envios">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="reports">Relatórios e resumos</SelectItem>
            {reportOrder.map((t) => (
              <SelectItem key={t} value={t}>
                {reportMeta[t].title}
              </SelectItem>
            ))}
            <SelectItem value="owners">Resumo para os donos</SelectItem>
            <SelectItem value="notices">E-mail dos avisos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="min-w-0 overflow-hidden">
        {query.isPending ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Carregando os envios">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-9 rounded-md" />
            ))}
          </div>
        ) : query.isError ? (
          <p className="p-8 text-center text-sm text-destructive">Não foi possível carregar os envios.</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Nenhum envio ainda.</p>
        ) : (
          <ul
            className={cn("divide-y divide-border/70 transition-opacity", query.isPlaceholderData && "opacity-60")}
            aria-busy={query.isPlaceholderData}
          >
            {rows.map((r) => {
              const s =
                r.test && r.status === "sent"
                  ? { label: "Teste", className: neutral }
                  : (statuses[r.status] ?? { label: r.status, className: neutral });
              return (
                <li key={r.id} className="flex items-center gap-x-4 px-4 py-3 md:px-5">
                  <span className="w-11 shrink-0 text-xs leading-tight tabular-nums text-muted-foreground">
                    {format(new Date(r.at), "dd/MM", { locale: ptBR })}
                    <br />
                    {format(new Date(r.at), "HH:mm")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.title}</p>
                    <p
                      className={cn("truncate text-xs", r.error ? "text-destructive" : "text-muted-foreground")}
                      title={r.error ?? undefined}
                    >
                      {r.error ?? r.target}
                    </p>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", s.className)}>
                    {s.label}
                  </span>
                  {r.open && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 shrink-0 px-2.5"
                      onClick={r.open}
                      aria-label={`Ver ${r.title}`}
                    >
                      Ver
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {query.data?.more && (
          <div className="border-t border-border/70 p-2 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLimit((n) => n + MORE)}
              disabled={query.isPlaceholderData}
            >
              Mostrar mais
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
