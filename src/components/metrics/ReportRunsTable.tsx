import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { reportMeta, type ReportRun, type ReportType } from "@/lib/team-reports";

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

export function ReportRunsTable({ runs, onOpen }: { runs: ReportRun[]; onOpen: (run: ReportRun) => void }) {
  return (
    <Card className="min-w-0 p-4 md:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Histórico de envios</h3>
        <p className="text-xs text-muted-foreground">
          Os últimos relatórios gerados, automáticos e manuais, com o conteúdo exato que foi para o n8n.
        </p>
      </div>
      {runs.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhum relatório enviado ainda.</p>
      ) : (
        <div className="overflow-x-auto">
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
              {runs.map((run) => (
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
                  <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={run.recipients.join(", ")}>
                    {run.recipients.join(", ") || "—"}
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
      )}
    </Card>
  );
}
