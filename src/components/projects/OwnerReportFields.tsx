import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { blankOwner, type OwnerReportForm } from "@/hooks/useOwnerReportForm";
import { notifyError } from "@/lib/errors";
import { weekdayShort } from "@/lib/team-reports";
import {
  fetchOwnerReportSettings,
  MAX_OWNER_RECIPIENTS,
  previewOwnerReport,
  sendOwnerReportTest,
  type OwnerRecipient,
} from "@/lib/project-owner-reports";

export const OWNER_REPORT_EMPTY_NOTE = "Sem movimento no período: neste dia o dono não recebe e-mail.";

/** "segunda a sexta" / "seg, qua e sex" a partir dos dias configurados (0 = domingo). */
function daysLabel(days: number[]) {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(",") === "1,2,3,4,5") return "Todo dia útil";
  if (sorted.length === 7) return "Todo dia";
  if (!sorted.length) return "Nenhum dia";
  const names = sorted.map((d) => weekdayShort[d].toLowerCase());
  return `Nas ${names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0]}`;
}

/** Aba "Resumo para o dono" de Editar projeto: liga/desliga, e-mails, prévia e teste. Só Admin. */
export function OwnerReportFields({ projectId, form }: { projectId: string; form: OwnerReportForm }) {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["owner-report-settings"],
    queryFn: fetchOwnerReportSettings,
    staleTime: 60_000,
  });

  const { enabled, setEnabled, rows, setRows } = form;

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
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["report-runs"] }),
  });

  const setRow = (i: number, patch: Partial<OwnerRecipient>) =>
    setRows((list) => list.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const removeRow = (i: number) =>
    setRows((list) => (list.length > 1 ? list.filter((_, idx) => idx !== i) : [blankOwner()]));

  const s = settingsQuery.data;
  const hour = String(s?.send_hour ?? 8).padStart(2, "0");
  const when = s ? `${daysLabel(s.weekdays)} às ${hour}h` : "Todo dia útil às 8h";

  if (form.status === "loading") return <Skeleton className="h-48 rounded-xl" />;
  if (form.status === "error") {
    return <p className="py-8 text-center text-sm text-destructive">Não foi possível carregar o resumo para o dono.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <Label htmlFor="owner-report-enabled">Enviar resumo por e-mail</Label>
          <p className="mt-1 text-sm text-muted-foreground">{when}, com o que andou no projeto no dia anterior.</p>
        </div>
        <Switch id="owner-report-enabled" checked={enabled} onCheckedChange={setEnabled} />
      </div>

      <div className="space-y-2">
        <Label>Quem recebe</Label>
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_1.4fr]">
              <Input
                value={r.name}
                onChange={(e) => setRow(i, { name: e.target.value })}
                placeholder="Nome"
                aria-label={`Nome do dono ${i + 1}`}
              />
              <Input
                type="email"
                value={r.email}
                onChange={(e) => setRow(i, { email: e.target.value })}
                placeholder="E-mail"
                aria-label={`E-mail do dono ${i + 1}`}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 text-muted-foreground"
              onClick={() => removeRow(i)}
              aria-label={`Remover dono ${i + 1}`}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 text-primary hover:text-primary"
          onClick={() => setRows((l) => [...l, blankOwner()])}
          disabled={rows.length >= MAX_OWNER_RECIPIENTS}
        >
          <Plus className="mr-1.5 h-4 w-4" /> Adicionar pessoa
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={openPreview} title="Ver como vai sair, sem enviar">
          Ver prévia
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => sendTest.mutate()}
          disabled={sendTest.isPending}
          title="Manda o resumo só para o seu e-mail"
        >
          {sendTest.isPending ? "Enviando..." : "Enviar teste para mim"}
        </Button>
      </div>

      <ReportPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        loading={previewLoading}
        content={preview}
      />
    </div>
  );
}
