import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

  // Responsável: só quem participa do projeto escolhido.
  const members = useMemo(() => {
    if (projectId === NONE) return [];
    const ids = [...(data.membersByProject.get(projectId) ?? [])];
    return ids
      .map((id) => data.profileIndex.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p && (p as { is_active?: boolean }).is_active !== false)
      .sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR"));
  }, [projectId, data.membersByProject, data.profileIndex]);

  const assigneeOutside = assigneeId !== NONE && projectId !== NONE && !members.some((m) => m.id === assigneeId);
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
      if (fixed) {
        return updateDraft(draft.id, { assignee_id: input.assignee_id, estimated_minutes: input.estimated_minutes, priority });
      }
      return updateDraft(draft.id, input);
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
              <Select value={assigneeId} onValueChange={setAssigneeId} disabled={projectId === NONE}>
                <SelectTrigger>
                  <SelectValue placeholder={projectId === NONE ? "Escolha o projeto antes" : "A definir"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>A definir</SelectItem>
                  {members.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {profileLabel(p)}
                    </SelectItem>
                  ))}
                  {assigneeOutside && (
                    <SelectItem value={assigneeId} disabled>
                      {profileLabel(data.profileIndex.get(assigneeId))} (fora do projeto)
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
              {projectId === NONE ? (
                <p className="text-xs text-muted-foreground">Mostra só quem participa do projeto.</p>
              ) : assigneeOutside ? (
                <p className="text-xs text-destructive">Essa pessoa não participa do projeto. Adicione na equipe ou troque.</p>
              ) : members.length === 0 ? (
                <p className="text-xs text-warning">O projeto não tem ninguém na equipe.</p>
              ) : null}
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
