import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  fetchReportRunsPage,
  formatWhatsapp,
  reportMeta,
  reportOrder,
  RUNS_PAGE_SIZE,
  type ReportRunSummary,
  type ReportType,
} from "@/lib/team-reports";

const statusStyles: Record<string, { label: string; className: string }> = {
  sent: { label: "Enviado", className: "bg-success/15 text-success border border-success/30" },
  failed: { label: "Falhou", className: "bg-destructive/15 text-destructive border border-destructive/30" },
  skipped: { label: "Pulado", className: "bg-secondary text-secondary-foreground border border-border" },
};

export function RunStatusBadge({ status }: { status: string }) {
  const s = statusStyles[status] ?? statusStyles.skipped;
  return (
    <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold", s.className)}>
      {s.label}
    </span>
  );
}

type TypeFilter = ReportType | "all";

/** "Grupo do WhatsApp" ou "+55 (81) 99794-4762 +2": cabe na coluna; a lista toda fica no title. */
function recipientsLabel(list: string[]) {
  if (!list.length) return "—";
  if (list.every((r) => r.endsWith("@g.us"))) return list.length > 1 ? `${list.length} grupos` : "Grupo do WhatsApp";
  return `${formatWhatsapp(list[0])}${list.length > 1 ? ` +${list.length - 1}` : ""}`;
}

/**
 * Histórico paginado no servidor: cada página traz só as colunas da lista (o conteúdo de
 * cada envio vem ao clicar em "Ver conteúdo"). A página atual continua na tela enquanto a
 * próxima carrega, e a seguinte já fica pré-carregada para a troca ser instantânea.
 */
export function ReportRunsTable({ onOpen }: { onOpen: (run: ReportRunSummary) => void }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [type, setType] = useState<TypeFilter>("all");

  const runsQuery = useQuery({
    queryKey: ["report-runs", "page", type, page],
    queryFn: () => fetchReportRunsPage(page, type),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const total = runsQuery.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / RUNS_PAGE_SIZE));
  const rows = runsQuery.data?.rows ?? [];

  // Um envio novo (ou um filtro) pode diminuir o total: não deixa a página "sobrar".
  useEffect(() => {
    if (runsQuery.data && page > pageCount - 1) setPage(pageCount - 1);
  }, [runsQuery.data, page, pageCount]);

  // Pré-carrega a próxima página.
  useEffect(() => {
    if (page + 1 < pageCount) {
      queryClient.prefetchQuery({
        queryKey: ["report-runs", "page", type, page + 1],
        queryFn: () => fetchReportRunsPage(page + 1, type),
        staleTime: 30_000,
      });
    }
  }, [queryClient, page, pageCount, type]);

  const first = total ? page * RUNS_PAGE_SIZE + 1 : 0;
  const last = Math.min(total, (page + 1) * RUNS_PAGE_SIZE);
  const changingPage = runsQuery.isPlaceholderData;

  return (
    <Card className="min-w-0 p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">Histórico de envios</h3>
          <p className="text-xs text-muted-foreground">
            Todos os disparos, automáticos e manuais, com o conteúdo exato que foi para o n8n.
          </p>
        </div>
        <Select
          value={type}
          onValueChange={(v) => {
            setType(v as TypeFilter);
            setPage(0);
          }}
        >
          <SelectTrigger className="h-9 w-[200px] text-xs" aria-label="Filtrar por relatório">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os disparos</SelectItem>
            {reportOrder.map((t) => (
              <SelectItem key={t} value={t}>
                {reportMeta[t].title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {runsQuery.isError ? (
        <p className="py-8 text-center text-sm text-destructive">Não foi possível carregar o histórico.</p>
      ) : runsQuery.isPending ? (
        <div className="space-y-2" aria-busy="true" aria-label="Carregando histórico">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 rounded-md" />
          ))}
        </div>
      ) : total === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {type === "all" ? "Nenhum relatório enviado ainda." : `Nenhum envio de ${reportMeta[type].title.toLowerCase()} ainda.`}
        </p>
      ) : (
        <>
          <div className={cn("overflow-x-auto transition-opacity", changingPage && "opacity-60")} aria-busy={changingPage}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Relatório</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Para</TableHead>
                  <TableHead className="text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="whitespace-nowrap text-xs tabular-nums">
                      {format(new Date(run.created_at), "dd/MM HH:mm", { locale: ptBR })}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {reportMeta[run.report_type as ReportType]?.title ?? run.report_type}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {run.trigger === "cron" ? "Automático" : "Manual"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <RunStatusBadge status={run.status} />
                        {run.error && (
                          <span className="max-w-[280px] truncate text-xs text-muted-foreground" title={run.error}>
                            {run.error}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className="max-w-[220px] truncate text-xs text-muted-foreground"
                      title={run.recipients.map(formatWhatsapp).join(", ")}
                    >
                      {recipientsLabel(run.recipients)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => onOpen(run)}>
                        Ver conteúdo
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
            <p className="text-xs tabular-nums text-muted-foreground">
              {first}–{last} de {total}
            </p>
            {pageCount > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0 || changingPage}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="min-w-[90px] text-center text-xs tabular-nums text-muted-foreground">
                  Página {page + 1} de {pageCount}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={page >= pageCount - 1 || changingPage}
                  aria-label="Próxima página"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
