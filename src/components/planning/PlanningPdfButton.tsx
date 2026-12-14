import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { notifyError } from "@/lib/errors";
import { planningLabel, type Planning } from "@/lib/planning";
import { downloadPlanningPdf } from "@/lib/planning-pdf-data";
import { fetchTranscripts } from "@/lib/transcript";
import { fetchMeetingNotes, noteView } from "@/lib/meeting-notes";

/** "Gerar PDF da ata": resumo e tarefas por pessoa; a transcrição completa é opcional. */
export function PlanningPdfButton({
  planning,
  size = "default",
  variant = "outline",
  label = "Gerar PDF da ata",
}: {
  planning: Planning;
  size?: "default" | "sm";
  variant?: "outline" | "ghost";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [withTranscript, setWithTranscript] = useState(false);
  const [withNotes, setWithNotes] = useState(true);
  const [busy, setBusy] = useState(false);

  const { data: parts = [] } = useQuery({
    queryKey: ["planning-transcripts", planning.id],
    queryFn: () => fetchTranscripts(planning.id),
    enabled: open,
    meta: { silent: true },
    retry: false,
  });
  const transcript = parts.length > 0;
  const { data: notes = [] } = useQuery({
    queryKey: ["planning-meeting-notes", planning.id],
    queryFn: () => fetchMeetingNotes(planning.id),
    enabled: open,
    meta: { silent: true },
    retry: false,
  });
  const hasNotes = notes.some((n) => !noteView(n).empty);

  const generate = async () => {
    setBusy(true);
    try {
      await downloadPlanningPdf(planning, withTranscript && transcript, withNotes && hasNotes);
      toast.success("PDF da ata baixado.");
      setOpen(false);
    } catch (e) {
      notifyError(e, "Não foi possível gerar o PDF.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={size === "sm" ? "h-7 text-xs" : undefined}
        onClick={() => {
          setWithTranscript(false);
          setWithNotes(true);
          setOpen(true);
        }}
      >
        <FileDown className={size === "sm" ? "mr-1 h-3.5 w-3.5" : "mr-1.5 h-4 w-4"} /> {label}
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileDown className="h-5 w-5 text-primary" /> PDF da ata
            </DialogTitle>
            <DialogDescription>
              Semana {planningLabel(planning.week_start, planning.week_end)}: objetivo, resumo da reunião, tarefas por pessoa com a carga e pendências que voltaram ao
              backlog.
              {planning.status === "preparing" && " O planning ainda está em preparação: o PDF sai como rascunho."}
            </DialogDescription>
          </DialogHeader>
          <Label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal">
            <Checkbox
              className="mt-0.5"
              checked={withNotes && hasNotes}
              disabled={!hasNotes}
              onCheckedChange={(v) => setWithNotes(v === true)}
            />
            <span>
              <span className="block text-sm font-medium">Incluir resumo e decisões</span>
              <span className="block text-xs text-muted-foreground">
                {hasNotes ? "Vai no começo do PDF, projeto por projeto, na ordem da pauta." : "Este planning ainda não tem resumo da reunião."}
              </span>
            </span>
          </Label>
          <Label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal">
            <Checkbox
              className="mt-0.5"
              checked={withTranscript}
              disabled={!transcript}
              onCheckedChange={(v) => setWithTranscript(v === true)}
            />
            <span>
              <span className="block text-sm font-medium">Incluir a transcrição completa</span>
              <span className="block text-xs text-muted-foreground">
                {transcript ? "Vai no fim do PDF, projeto por projeto. Pode deixar o arquivo longo." : "Este planning não tem transcrição."}
              </span>
            </span>
          </Label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={generate} disabled={busy}>
              {busy ? "Gerando..." : "Baixar PDF"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
