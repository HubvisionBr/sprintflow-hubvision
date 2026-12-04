import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { NotebookPen, Pencil, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { notifyError } from "@/lib/errors";
import { noteView, parseDecisions, restoreAiNote, saveMeetingNote, type MeetingNote } from "@/lib/meeting-notes";

/**
 * Resumo e decisões de um projeto da reunião (aba Reunião). A IA escreve ao ler a transcrição;
 * o Admin pode editar antes de gerar o PDF da ata. A versão editada fica, mesmo que a IA leia
 * de novo: aí aparece "A IA tem um resumo novo" para ele escolher.
 */
export function TopicNotes({
  planningId,
  projectId,
  topicName,
  note,
  reading,
}: {
  planningId: string;
  projectId: string | null;
  topicName: string;
  note: MeetingNote | null;
  /** A IA está lendo este projeto agora. */
  reading: boolean;
}) {
  const queryClient = useQueryClient();
  const view = noteView(note);
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState("");
  const [decisions, setDecisions] = useState("");
  const [showNew, setShowNew] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["planning-meeting-notes", planningId] });

  const save = useMutation({
    mutationFn: () => saveMeetingNote(planningId, projectId, note, { summary, decisions: parseDecisions(decisions) }),
    onSuccess: () => {
      refresh();
      setEditing(false);
      toast.success(`Resumo de ${topicName} salvo.`);
    },
    onError: (e) => notifyError(e),
  });
  const takeNew = useMutation({
    mutationFn: () => restoreAiNote(note!.id),
    onSuccess: () => {
      refresh();
      setShowNew(false);
      toast.success("Agora vale o resumo novo da IA.");
    },
    onError: (e) => notifyError(e),
  });

  const startEdit = () => {
    setSummary(view.summary);
    setDecisions(view.decisions.join("\n"));
    setEditing(true);
  };

  if (editing) {
    return (
      <div className="space-y-3 rounded-md border bg-muted/20 p-3">
        <div className="space-y-1.5">
          <Label htmlFor={`summary-${projectId ?? "geral"}`}>Resumo</Label>
          <Textarea
            id={`summary-${projectId ?? "geral"}`}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={4}
            placeholder="O que foi conversado sobre este projeto."
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`decisions-${projectId ?? "geral"}`}>Decisões</Label>
          <Textarea
            id={`decisions-${projectId ?? "geral"}`}
            value={decisions}
            onChange={(e) => setDecisions(e.target.value)}
            rows={4}
            placeholder={"Uma decisão por linha. Ex.:\nA entrega passa para sexta"}
          />
          <p className="text-xs text-muted-foreground">Uma por linha. Vão no começo do PDF da ata.</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <NotebookPen className="h-4 w-4 shrink-0 text-primary" />
        <p className="flex-1 text-sm font-medium">
          Resumo e decisões
          {view.edited && <span className="ml-2 text-xs font-normal text-muted-foreground">editado por você</span>}
        </p>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={startEdit}>
          <Pencil className="mr-1 h-3 w-3" /> {view.empty ? "Escrever" : "Editar"}
        </Button>
      </div>

      {view.newAi && (
        <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span className="flex-1">A IA leu de novo e tem um resumo novo. O seu continua valendo até você escolher.</span>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowNew((v) => !v)}>
              {showNew ? "Esconder" : "Ver o novo"}
            </Button>
            <Button size="sm" variant="outline" className="h-7 bg-card text-xs" onClick={() => takeNew.mutate()} disabled={takeNew.isPending}>
              Usar o novo
            </Button>
          </div>
          {showNew && <NoteBody summary={note?.ai_summary ?? ""} decisions={note?.ai_decisions ?? []} muted />}
        </div>
      )}

      {view.empty ? (
        <p className="text-xs text-muted-foreground">
          {reading
            ? "O resumo aparece aqui quando a IA terminar de ler, junto com as atividades."
            : "Sem resumo ainda. A IA escreve ao ler a transcrição (para reuniões lidas antes desta versão, use “Gerar atividades de novo”), ou escreva você."}
        </p>
      ) : (
        <NoteBody summary={view.summary} decisions={view.decisions} />
      )}
    </div>
  );
}

function NoteBody({ summary, decisions, muted }: { summary: string; decisions: string[]; muted?: boolean }) {
  return (
    <div className={muted ? "space-y-1.5 text-muted-foreground" : "space-y-1.5"}>
      {summary && <p className="whitespace-pre-line text-sm">{summary}</p>}
      {decisions.length > 0 && (
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Decisões</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
            {decisions.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
