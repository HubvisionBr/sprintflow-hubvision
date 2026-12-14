import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { RunStatusBadge } from "@/components/metrics/ReportRunsTable";
import { notifyError } from "@/lib/errors";
import { weekdayShort } from "@/lib/team-reports";
import {
  fetchEnabledOwnerProjects,
  fetchOwnerReportRunContent,
  fetchOwnerReportRuns,
  fetchOwnerReportSettings,
  updateOwnerReportSettings,
  type OwnerReportRun,
} from "@/lib/project-owner-reports";

const hours = Array.from({ length: 24 }, (_, h) => h);

function RunBadge({ run }: { run: OwnerReportRun }) {
  if (run.trigger === "test") {
    return (
      <span className="inline-flex items-center rounded border border-border bg-secondary px-1.5 py-0.5 text-xs font-semibold text-secondary-foreground">
        Teste
      </span>
    );
  }
  return <RunStatusBadge status={run.status} />;
}

/** Configurações → Disparos: resumo diário por e-mail para os donos dos projetos. */
export function OwnerReportsSection() {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({ queryKey: ["owner-report-settings"], queryFn: fetchOwnerReportSettings });
  const enabledQuery = useQuery({ queryKey: ["owner-report-enabled"], queryFn: fetchEnabledOwnerProjects });
  const runsQuery = useQuery({
    queryKey: ["owner-report-runs"],
    queryFn: () => fetchOwnerReportRuns(20),
    staleTime: 30_000,
  });

  const settings = settingsQuery.data;
  const [enabled, setEnabled] = useState(true);
  const [sendHour, setSendHour] = useState(8);
  const [weekdays, setWeekdays] = useState<string[]>([]);

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.enabled);
    setSendHour(settings.send_hour);
    setWeekdays(settings.weekdays.map(String));
  }, [settings]);

  const sortedWeekdays = weekdays.map(Number).sort((a, b) => a - b);
  const dirty =
    !!settings &&
    (enabled !== settings.enabled ||
      sendHour !== settings.send_hour ||
      sortedWeekdays.join(",") !== [...settings.weekdays].sort((a, b) => a - b).join(","));

  const save = useMutation({
    mutationFn: async () => {
      if (!sortedWeekdays.length) throw new Error("Escolha pelo menos um dia da semana.");
      await updateOwnerReportSettings({ enabled, send_hour: sendHour, weekdays: sortedWeekdays });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-report-settings"] });
      toast.success("Configuração salva");
    },
    onError: (e) => notifyError(e),
  });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewContent | null>(null);

  const openRun = async (run: OwnerReportRun) => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const content = await queryClient.fetchQuery({
        queryKey: ["owner-report-runs", "content", run.id],
        queryFn: () => fetchOwnerReportRunContent(run.id),
        staleTime: Infinity,
      });
      setPreview({
        title: `Resumo do dono · ${run.project_name}`,
        subject: run.subject,
        meta: new Date(run.created_at).toLocaleString("pt-BR"),
        text: content.content_text,
        html: content.content_html,
        warning: run.error,
      });
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, "Não foi possível abrir o conteúdo do envio.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const projects = enabledQuery.data ?? [];
  const runs = runsQuery.data ?? [];

  return (
    <section aria-labelledby="disparos-donos" className="space-y-3">
      <h2 id="disparos-donos" className="font-display text-lg font-semibold tracking-tight">
        Resumo dos donos de projeto
      </h2>
      <Card className="min-w-0 space-y-5 p-4 md:p-6">
        {settingsQuery.isPending ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : !settings ? (
          <p className="text-sm text-muted-foreground">
            A configuração do resumo dos donos ainda não existe no banco. Aplique a migração{" "}
            <code>resumo_dono_projeto</code>.
          </p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold">E-mail diário para o dono</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Cada dono recebe por e-mail o que andou no projeto desde o último envio. Quem recebe é definido em cada
                  projeto, em Meus projetos. Projeto sem movimento não recebe e-mail.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Label htmlFor="owner-reports-enabled" className="text-xs text-muted-foreground">
                  {enabled ? "Ligado" : "Desligado"}
                </Label>
                <Switch id="owner-reports-enabled" checked={enabled} onCheckedChange={setEnabled} />
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-3 rounded-lg bg-muted/30 p-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Horário</Label>
                <Select value={String(sendHour)} onValueChange={(v) => setSendHour(Number(v))}>
                  <SelectTrigger className="h-9 w-[96px] bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {hours.map((h) => (
                      <SelectItem key={h} value={String(h)}>
                        {String(h).padStart(2, "0")}:00
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label className="text-xs">Dias</Label>
                <ToggleGroup
                  type="multiple"
                  value={weekdays}
                  onValueChange={setWeekdays}
                  className="flex-wrap justify-start gap-1"
                >
                  {weekdayShort.map((label, d) => (
                    <ToggleGroupItem
                      key={d}
                      value={String(d)}
                      size="sm"
                      className="h-9 w-10 border border-border bg-background text-xs data-[state=on]:border-primary/40 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                    >
                      {label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="ml-auto flex items-end gap-3">
                {dirty && (
                  <p className="flex items-center gap-1.5 pb-2 text-xs font-medium text-primary">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Alterações não salvas
                  </p>
                )}
                <Button size="sm" className="h-9" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
                  <Save className="mr-1.5 h-3.5 w-3.5" /> {save.isPending ? "Salvando..." : "Salvar"}
                </Button>
              </div>
            </div>
          </>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Projetos com o resumo ligado</h3>
          {enabledQuery.isPending ? (
            <Skeleton className="h-10 rounded-md" />
          ) : enabledQuery.isError ? (
            <p className="text-sm text-destructive">Não foi possível carregar os projetos.</p>
          ) : projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum projeto com o resumo ligado. Ligue em Meus projetos, ao editar o projeto.
            </p>
          ) : (
            <ul className="divide-y divide-border/70 rounded-lg border border-border">
              {projects.map((p) => (
                <li key={p.project_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{p.project_name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {p.recipients} {p.recipients === 1 ? "dono" : "donos"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Últimos envios</h3>
          {runsQuery.isPending ? (
            <Skeleton className="h-24 rounded-md" />
          ) : runsQuery.isError ? (
            <p className="text-sm text-destructive">Não foi possível carregar o histórico.</p>
          ) : runs.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum resumo enviado ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quando</TableHead>
                    <TableHead>Projeto</TableHead>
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
                      <TableCell className="max-w-[200px] truncate text-sm" title={run.project_name}>
                        {run.project_name}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <RunBadge run={run} />
                          {run.error && (
                            <span className="max-w-[280px] truncate text-xs text-muted-foreground" title={run.error}>
                              {run.error}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell
                        className="max-w-[220px] truncate text-xs text-muted-foreground"
                        title={run.recipients.join(", ")}
                      >
                        {run.recipients.length
                          ? `${run.recipients[0]}${run.recipients.length > 1 ? ` +${run.recipients.length - 1}` : ""}`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => openRun(run)}>
                          Ver conteúdo
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </Card>

      <ReportPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} loading={previewLoading} content={preview} />
    </section>
  );
}
