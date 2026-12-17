import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MinutesInput } from "@/components/MinutesInput";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { DRAFT_KIND_LABEL, createDraft, updateDraft, type DraftKind, type PlanningDraft } from "@/lib/planning";
import { priorityLabels, taskTypes } from "@/lib/task-constants";
import { parseMinutesInput } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

const NONE = "none";

/**
 * Criar ou editar uma atividade do planning. Nas tarefas que já existem (do backlog ou da
 * semana anterior), título e projeto ficam fixos: muda só responsável, tempo e prioridade.
 */
export function DraftDialog({
  data,
  open,
  draft,
  defaultAssignee,
  onOpenChange,
}: {
  data: PlanningData;
  open: boolean;
  /** null = nova atividade. */
  draft: PlanningDraft | null;
  defaultAssignee?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const fixed = !!draft && draft.kind !== "new";
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState(NONE);
  const [assigneeId, setAssigneeId] = useState(NONE);
  const [estimate, setEstimate] = useState("");
  const [priority, setPriority] = useState("medium");
  const [taskType, setTaskType] = useState(NONE);

  useEffect(() => {
    if (!open) return;
    setTitle(draft?.title ?? "");
    setDescription(draft?.description ?? "");
    setProjectId(draft?.project_id ?? NONE);
    setAssigneeId(draft?.assignee_id ?? defaultAssignee ?? NONE);
    setEstimate(draft?.estimated_minutes != null ? String(draft.estimated_minutes) : "");
    setPriority(draft?.priority ?? "medium");
    setTaskType(draft?.task_type ?? NONE);
  }, [open, draft, defaultAssignee]);

  // Responsável: só quem participa do planning. Quem é do projeto aparece primeiro;
  // quem não é entra na equipe do projeto ao finalizar o planning.
  const { members, others } = useMemo(() => {
    const inProject = projectId !== NONE ? data.membersByProject.get(projectId) ?? new Set<string>() : new Set<string>();
    const people = data.people;
    return { members: people.filter((p) => inProject.has(p.id)), others: people.filter((p) => !inProject.has(p.id)) };
  }, [projectId, data.membersByProject, data.people]);

  // Responsável que saiu do planning: aparece para dar para trocar.
  const notParticipant = assigneeId !== NONE && !data.people.some((p) => p.id === assigneeId);
  const assigneeOutside = !notParticipant && assigneeId !== NONE && projectId !== NONE && !members.some((m) => m.id === assigneeId);
  const minutes = estimate.trim() ? parseMinutesInput(estimate) : null;
  const estimateInvalid = estimate.trim() !== "" && minutes == null;
  const canSave = title.trim().length >= 2 && !estimateInvalid;

  const save = useMutation({
    mutationFn: async () => {
      const input = {
        title: title.trim(),
        description: description.trim() || null,
        project_id: projectId === NONE ? null : projectId,
        assignee_id: assigneeId === NONE ? null : assigneeId,
        estimated_minutes: minutes,
        priority,
        task_type: taskType === NONE ? null : taskType,
      };
      if (!draft) return createDraft(data.planning.id, input);
      // Salvar uma sugestão da IA conta como revisada.
      const reviewed = draft.source === "ai" ? { review_status: "confirmed" } : {};
      if (fixed) {
        return updateDraft(draft.id, { assignee_id: input.assignee_id, estimated_minutes: input.estimated_minutes, priority, ...reviewed });
      }
      return updateDraft(draft.id, { ...input, ...reviewed });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      toast.success(draft ? "Atividade atualizada." : "Atividade criada.");
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const projectOptions = data.plannableProjects;
  const projectLabel = projectId !== NONE ? data.projectName.get(projectId) ?? "Projeto" : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" />
            {draft ? "Editar atividade" : "Nova atividade"}
            {draft && draft.kind !== "new" && (
              <span className="rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-xs font-medium text-info">
                {DRAFT_KIND_LABEL[draft.kind as DraftKind]}
              </span>
            )}
          </DialogTitle>
          {draft?.source === "ai" && (draft.ai_evidence || draft.ai_note) && (
            <div className="space-y-1 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-xs">
              <p className="flex items-center gap-1.5 font-medium text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Sugerida pela IA
                {draft.review_status === "pending" ? " · a revisar (salvar confirma)" : " · revisada"}
              </p>
              {draft.ai_evidence && (
                <p className="text-foreground">
                  {draft.ai_timestamp && <span className="mr-1 font-mono text-muted-foreground">[{draft.ai_timestamp}]</span>}
                  "{draft.ai_evidence}"
                </p>
              )}
              {draft.ai_note && <p className="text-warning">{draft.ai_note}</p>}
            </div>
          )}
          <DialogDescription>
            {fixed
              ? "Tarefa que já existe: dá para mudar o responsável, o tempo e a prioridade."
              : "Vira tarefa ao finalizar o planning. Precisa de projeto e responsável."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="draft-title">
              Título <span className="text-destructive">*</span>
            </Label>
            <Input
              id="draft-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={fixed}
              placeholder="Ex: Ajustar a tela de login"
              autoFocus={!draft}
            />
          </div>

          {!fixed && (
            <div className="space-y-1.5">
              <Label htmlFor="draft-description">Descrição</Label>
              <Textarea id="draft-description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Projeto</Label>
              {fixed ? (
                <Input value={projectLabel} disabled />
              ) : (
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha o projeto" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>A definir</SelectItem>
                    {projectOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Responsável</Label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger>
                  <SelectValue placeholder="A definir" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>A definir</SelectItem>
                  {notParticipant && (
                    <SelectItem value={assigneeId} disabled>
                      {profileLabel(data.profileIndex.get(assigneeId))}
                    </SelectItem>
                  )}
                  {members.length > 0 && (
                    <SelectGroup>
                      <SelectLabel className="text-xs text-muted-foreground">Do projeto</SelectLabel>
                      {members.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {profileLabel(p)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {others.length > 0 && (
                    <SelectGroup>
                      <SelectLabel className="text-xs text-muted-foreground">
                        {projectId === NONE ? "Pessoas" : "Outras pessoas · entram no projeto ao finalizar"}
                      </SelectLabel>
                      {others.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {profileLabel(p)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
              {notParticipant && <p className="text-xs text-warning">Não participa deste planning. Escolha outra pessoa ou inclua nos participantes.</p>}
              {assigneeOutside && (
                <p className="text-xs text-info">
                  {profileLabel(data.profileIndex.get(assigneeId))} não participa de {projectLabel}: entra no projeto ao finalizar o planning.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="draft-estimate">Tempo estimado (minutos)</Label>
            <MinutesInput id="draft-estimate" value={estimate} onChange={setEstimate} placeholder="Ex: 120 ou 2h" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Prioridade</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(priorityLabels).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!fixed && (
              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select value={taskType} onValueChange={setTaskType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sem tipo</SelectItem>
                    {taskTypes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!canSave || save.isPending}>
            {save.isPending ? "Salvando..." : draft ? "Salvar" : "Criar atividade"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
