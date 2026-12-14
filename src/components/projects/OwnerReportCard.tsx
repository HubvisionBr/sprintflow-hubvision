import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { notifyError } from "@/lib/errors";
import { weekdayShort } from "@/lib/team-reports";
import {
  fetchOwnerReportConfig,
  fetchOwnerReportSettings,
  MAX_OWNER_RECIPIENTS,
  previewOwnerReport,
  saveOwnerReportConfig,
  sendOwnerReportTest,
  validateRecipients,
  type OwnerRecipient,
} from "@/lib/project-owner-reports";

export const OWNER_REPORT_EMPTY_NOTE = "Sem movimento no período: neste dia o dono não recebe e-mail.";

const blank = (): OwnerRecipient => ({ name: "", email: "" });

/** "segunda a sexta" / "seg, qua e sex" a partir dos dias configurados (0 = domingo). */
function daysLabel(days: number[]) {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(",") === "1,2,3,4,5") return "Todo dia útil";
  if (sorted.length === 7) return "Todo dia";
  if (!sorted.length) return "Nenhum dia";
  const names = sorted.map((d) => weekdayShort[d].toLowerCase());
  return `Nas ${names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0]}`;
}

/** Resumo para o dono do projeto: liga/desliga, e-mails dos donos, prévia e teste. Só Admin. */
export function OwnerReportCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();

  const configQuery = useQuery({
    queryKey: ["owner-report", projectId],
    queryFn: () => fetchOwnerReportConfig(projectId),
  });
  const settingsQuery = useQuery({
    queryKey: ["owner-report-settings"],
    queryFn: fetchOwnerReportSettings,
    staleTime: 60_000,
  });

  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState<OwnerRecipient[]>([blank()]);

  useEffect(() => {
    if (!configQuery.data) return;
    setEnabled(configQuery.data.enabled);
    setRows(configQuery.data.recipients.length ? configQuery.data.recipients : [blank()]);
  }, [configQuery.data]);

  const checked = validateRecipients(rows);
  const saved = configQuery.data;
  const dirty =
    !!saved &&
    (enabled !== saved.enabled ||
      JSON.stringify(checked.valid) !== JSON.stringify(saved.recipients) ||
      !!checked.error);

  const save = useMutation({
    mutationFn: async () => {
      if (checked.error) throw new Error(checked.error);
      if (enabled && !checked.valid.length) throw new Error("Informe pelo menos um e-mail para ligar o resumo.");
      await saveOwnerReportConfig(projectId, { enabled, recipients: checked.valid });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-report", projectId] });
      queryClient.invalidateQueries({ queryKey: ["owner-report-enabled"] });
      toast.success("Resumo do dono salvo");
    },
    onError: (e) => notifyError(e),
  });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewContent | null>(null);

  const openPreview = async () => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const r = await previewOwnerReport(projectId);
      setPreview({
        title: "Prévia do resumo para o dono",
        subject: r.subject,
        // O assunto já traz o período; não repete.
        meta: r.subject.includes(r.period_label) ? undefined : r.period_label,
        text: r.text,
        html: r.html,
        warning: [r.empty ? OWNER_REPORT_EMPTY_NOTE : null, r.warning].filter(Boolean).join(" ") || null,
      });
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, "Não foi possível gerar a prévia.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const sendTest = useMutation({
    mutationFn: () => sendOwnerReportTest(projectId),
    onSuccess: (r) => {
      if (r.status === "sent") toast.success(r.to ? `Teste enviado para ${r.to}` : "Teste enviado");
      else toast.error(r.error ?? "O teste não foi enviado.");
    },
    onError: (e) => notifyError(e, "Não foi possível enviar o teste."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["owner-report-runs"] }),
  });

  const setRow = (i: number, patch: Partial<OwnerRecipient>) =>
    setRows((list) => list.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const removeRow = (i: number) =>
    setRows((list) => (list.length > 1 ? list.filter((_, idx) => idx !== i) : [blank()]));

  const s = settingsQuery.data;
  const hour = String(s?.send_hour ?? 8).padStart(2, "0");
  const when = s ? `${daysLabel(s.weekdays)} às ${hour}h` : "Todo dia útil às 8h";

  if (configQuery.isPending) return <Skeleton className="h-48 rounded-xl" />;
  if (configQuery.isError) {
    return (
      <p className="rounded-lg border border-border p-3 text-sm text-destructive">
        Não foi possível carregar o resumo para o dono.
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Resumo para o dono</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {when} o dono recebe por e-mail o que andou no projeto no dia anterior: concluídas, em teste, em andamento,
            impedidas e próximas. Sem horas e sem detalhes internos.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Label htmlFor="owner-report-enabled" className="text-xs text-muted-foreground">
            {enabled ? "Ligado" : "Desligado"}
          </Label>
          <Switch id="owner-report-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-xs">Donos do projeto</Label>
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              value={r.name}
              onChange={(e) => setRow(i, { name: e.target.value })}
              placeholder="Nome"
              aria-label={`Nome do dono ${i + 1}`}
              className="h-9 min-w-0 flex-1"
            />
            <Input
              type="email"
              value={r.email}
              onChange={(e) => setRow(i, { email: e.target.value })}
              placeholder="E-mail"
              aria-label={`E-mail do dono ${i + 1}`}
              className="h-9 min-w-0 flex-[1.4]"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0"
              onClick={() => removeRow(i)}
              aria-label="Remover dono"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => setRows((l) => [...l, blank()])}
            disabled={rows.length >= MAX_OWNER_RECIPIENTS}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar outro
          </Button>
          {checked.error && <p className="text-xs text-destructive">{checked.error}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-t border-border/70 pt-3">
        <Button variant="ghost" size="sm" className="h-8 px-2.5" onClick={openPreview} title="Ver como vai sair, sem enviar">
          <Eye className="mr-1.5 h-3.5 w-3.5" /> Prévia
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2.5"
          onClick={() => sendTest.mutate()}
          disabled={sendTest.isPending}
          title="Manda o resumo só para o seu e-mail"
        >
          <Send className="mr-1.5 h-3.5 w-3.5" /> {sendTest.isPending ? "Enviando..." : "Enviar teste para mim"}
        </Button>
        <Button size="sm" className="ml-auto h-8" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
          <Save className="mr-1.5 h-3.5 w-3.5" /> {save.isPending ? "Salvando..." : "Salvar"}
        </Button>
      </div>

      <ReportPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} loading={previewLoading} content={preview} />
    </div>
  );
}
