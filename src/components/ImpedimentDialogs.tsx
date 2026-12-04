import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, CheckCircle2, ClipboardList, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MinutesInput } from "@/components/MinutesInput";
import { statusLabels } from "@/lib/task-constants";
import { parseMinutesInput } from "@/lib/work-time";
import {
  IMPEDIMENT_CATEGORIES,
  JUSTIFICATION_MAX,
  JUSTIFICATION_MIN,
  blockedForLabel,
  defaultDemandTitle,
  fetchLinkableTasks,
  impedimentCategoryLabel,
  type BlockPayload,
  type DemandDraft,
  type Impediment,
  type ImpedimentCategory,
} from "@/lib/impediments";

/** Membros do projeto que podem receber a demanda. */
export type DemandMember = { id: string; label: string };

/** Responsável + título da demanda (usado ao impedir e ao criar a demanda depois). */
function DemandFields({
  members,
  assigneeId,
  onAssignee,
  title,
  onTitle,
}: {
  members: DemandMember[];
  assigneeId: string;
  onAssignee: (id: string) => void;
  title: string;
  onTitle: (t: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Responsável</Label>
        <Select value={assigneeId} onValueChange={onAssignee}>
          <SelectTrigger>
            <SelectValue placeholder="Quem vai resolver?" />
          </SelectTrigger>
          <SelectContent>
            {members.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="demand-title">Título da demanda</Label>
        <Input id="demand-title" maxLength={160} value={title} onChange={(e) => onTitle(e.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">
        A demanda vai para o backlog do projeto, com o responsável escolhido. Quando ela for concluída, esta tarefa
        destrava sozinha.
      </p>
    </div>
  );
}

/** Janela "Sinalizar impedimento": motivo + justificativa obrigatória e, se quiser, a demanda. */
export function BlockTaskDialog({
  open,
  taskId,
  taskTitle,
  projectId,
  currentUserId,
  members = [],
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskId: string;
  taskTitle: string;
  /** Projeto da tarefa: lista as tarefas que podem ser ligadas ("Dependo de outra tarefa"). */
  projectId?: string | null;
  /** Quem está sinalizando: não aparece na lista "De quem você depende?". */
  currentUserId?: string | null;
  /** Membros do projeto. Sem membros, não há pessoa, tarefa nova nem demanda. */
  members?: DemandMember[];
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: BlockPayload) => void;
}) {
  const [category, setCategory] = useState<ImpedimentCategory>("person");
  const [justification, setJustification] = useState("");
  const [blockingUserId, setBlockingUserId] = useState("");
  const [withDemand, setWithDemand] = useState(true);
  const [taskMode, setTaskMode] = useState<"existing" | "new">("existing");
  const [linkedTaskId, setLinkedTaskId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [demandTitle, setDemandTitle] = useState("");

  const hasMembers = members.length > 0;
  useEffect(() => {
    if (open) {
      setCategory(hasMembers ? "person" : "study");
      setJustification("");
      setBlockingUserId("");
      setWithDemand(hasMembers);
      setTaskMode("existing");
      setLinkedTaskId("");
      setAssigneeId("");
      setDemandTitle(defaultDemandTitle(taskTitle));
    }
  }, [open, taskTitle, hasMembers]);

  // Tarefas do projeto que ainda podem travar esta (não concluídas, sem ser ela mesma).
  const { data: projectTasks = [] } = useQuery({
    queryKey: ["block-task-options", projectId],
    queryFn: () => fetchLinkableTasks(projectId!),
    enabled: open && category === "task" && !!projectId,
  });
  const taskOptions = projectTasks.filter((t) => t.id !== taskId);

  const others = members.filter((m) => m.id !== currentUserId);
  const length = justification.trim().length;
  const justificationOk = length >= JUSTIFICATION_MIN && length <= JUSTIFICATION_MAX;
  const titleOk = demandTitle.trim().length >= 3;

  let detailOk = true;
  if (category === "person") detailOk = !!blockingUserId && (!withDemand || titleOk);
  else if (category === "task") detailOk = taskMode === "existing" ? !!linkedTaskId : !!assigneeId && titleOk;
  else detailOk = !withDemand || (!!assigneeId && titleOk);
  const valid = justificationOk && detailOk;

  const submit = () => {
    const base = { category, justification: justification.trim() };
    if (category === "person") {
      onConfirm({
        ...base,
        blockingUserId,
        demand: withDemand ? { assigneeId: blockingUserId, title: demandTitle.trim() } : null,
      });
    } else if (category === "task") {
      onConfirm(
        taskMode === "existing"
          ? { ...base, linkedTaskId }
          : { ...base, demand: { assigneeId, title: demandTitle.trim() } }
      );
    } else {
      onConfirm({ ...base, demand: withDemand ? { assigneeId, title: demandTitle.trim() } : null });
    }
  };

  const needsMembers = (value: string) => (value === "person" || value === "task") && !hasMembers;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-destructive" /> Sinalizar impedimento
          </DialogTitle>
          <DialogDescription>
            Por que "{taskTitle}" não consegue avançar? A tarefa vai para a coluna Impedida até alguém resolver.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Motivo</Label>
            <RadioGroup
              value={category}
              onValueChange={(v) => {
                setCategory(v as ImpedimentCategory);
                // Pessoa: a tarefa para ela já vem marcada. Demais motivos: só se quiser.
                setWithDemand(v === "person");
              }}
              className="grid gap-1.5 sm:grid-cols-2"
            >
              {IMPEDIMENT_CATEGORIES.map((c) => (
                <Label
                  key={c.value}
                  htmlFor={`imp-${c.value}`}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm font-normal hover:bg-muted has-[[data-state=checked]]:border-destructive/50 has-[[data-state=checked]]:bg-destructive/5",
                    needsMembers(c.value) && "cursor-not-allowed opacity-50"
                  )}
                >
                  <RadioGroupItem id={`imp-${c.value}`} value={c.value} disabled={needsMembers(c.value)} />
                  {c.label}
                </Label>
              ))}
            </RadioGroup>
          </div>

          {category === "person" && (
            <div className="space-y-3 rounded-md border border-destructive/30 bg-destructive/5 p-3">
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <UserRound className="h-4 w-4" /> De quem você depende?
                </Label>
                <Select value={blockingUserId} onValueChange={setBlockingUserId}>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder={others.length ? "Escolha a pessoa" : "Ninguém mais no projeto"} />
                  </SelectTrigger>
                  <SelectContent>
                    {others.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Ela recebe um aviso no sino da plataforma. Só aparecem membros do projeto.
                </p>
              </div>
              <Label htmlFor="imp-person-demand" className="flex cursor-pointer items-center gap-2 font-normal">
                <Checkbox id="imp-person-demand" checked={withDemand} onCheckedChange={(v) => setWithDemand(v === true)} />
                Criar uma tarefa para essa pessoa resolver
              </Label>
              {withDemand && (
                <div className="space-y-2">
                  <Label htmlFor="demand-title-person">Título da tarefa</Label>
                  <Input
                    id="demand-title-person"
                    className="bg-background"
                    maxLength={160}
                    value={demandTitle}
                    onChange={(e) => setDemandTitle(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Vai para o backlog do projeto, com essa pessoa como responsável. Quando for concluída, esta tarefa
                    destrava sozinha.
                  </p>
                </div>
              )}
            </div>
          )}

          {category === "task" && (
            <div className="space-y-3 rounded-md border border-destructive/30 bg-destructive/5 p-3">
              <RadioGroup
                value={taskMode}
                onValueChange={(v) => setTaskMode(v as "existing" | "new")}
                className="grid gap-1.5 sm:grid-cols-2"
              >
                <Label
                  htmlFor="imp-task-existing"
                  className="flex cursor-pointer items-center gap-2 rounded-md border bg-background p-2 text-sm font-normal"
                >
                  <RadioGroupItem id="imp-task-existing" value="existing" /> Tarefa que já existe
                </Label>
                <Label
                  htmlFor="imp-task-new"
                  className="flex cursor-pointer items-center gap-2 rounded-md border bg-background p-2 text-sm font-normal"
                >
                  <RadioGroupItem id="imp-task-new" value="new" /> Criar nova tarefa
                </Label>
              </RadioGroup>
              {taskMode === "existing" ? (
                <div className="space-y-2">
                  <Label>De qual tarefa ela depende?</Label>
                  <Select value={linkedTaskId} onValueChange={setLinkedTaskId}>
                    <SelectTrigger className="bg-background">
                      <SelectValue placeholder={taskOptions.length ? "Escolha a tarefa" : "Nenhuma tarefa aberta no projeto"} />
                    </SelectTrigger>
                    <SelectContent>
                      {taskOptions.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title} · {statusLabels[t.status] ?? t.status}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Quando ela for concluída, esta tarefa destrava sozinha. O responsável dela recebe um aviso.
                  </p>
                </div>
              ) : (
                <DemandFields
                  members={members}
                  assigneeId={assigneeId}
                  onAssignee={setAssigneeId}
                  title={demandTitle}
                  onTitle={setDemandTitle}
                />
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="imp-justification">Justificativa</Label>
            <Textarea
              id="imp-justification"
              rows={3}
              maxLength={JUSTIFICATION_MAX}
              placeholder="Ex: Aguardando o João liberar o acesso à API de pagamentos."
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {length < JUSTIFICATION_MIN
                ? `Escreva pelo menos ${JUSTIFICATION_MIN} caracteres (faltam ${JUSTIFICATION_MIN - length}).`
                : `${length}/${JUSTIFICATION_MAX}`}
            </p>
          </div>

          {category !== "person" && category !== "task" && hasMembers && (
            <div className="space-y-3 rounded-md border p-3">
              <Label htmlFor="imp-with-demand" className="flex cursor-pointer items-center gap-2 font-medium">
                <Checkbox id="imp-with-demand" checked={withDemand} onCheckedChange={(v) => setWithDemand(v === true)} />
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                Criar demanda para resolver
              </Label>
              {withDemand && (
                <DemandFields
                  members={members}
                  assigneeId={assigneeId}
                  onAssignee={setAssigneeId}
                  title={demandTitle}
                  onTitle={setDemandTitle}
                />
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={!valid || loading} onClick={submit}>
            {loading ? "Salvando..." : "Marcar como impedida"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Janela "Resolver impedimento". Mostra o motivo, pede uma nota opcional e devolve a tarefa
 * para a coluna escolhida (padrão: de onde saiu). Indo para Concluído, pede os minutos.
 */
export function ResolveImpedimentDialog({
  open,
  taskTitle,
  impediment,
  toStatus,
  statusNames = statusLabels,
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskTitle: string;
  impediment: Impediment | null;
  /** Coluna de destino escolhida (ex.: arrastou para Testando). Sem ela, volta para onde estava. */
  toStatus?: string | null;
  /** Nomes das colunas (o Diário chama Concluído de "Feito"). */
  statusNames?: Record<string, string>;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: { note: string; actualMinutes?: number }) => void;
}) {
  const [note, setNote] = useState("");
  const [minutes, setMinutes] = useState("");

  useEffect(() => {
    if (open) {
      setNote("");
      setMinutes("");
    }
  }, [open]);

  const target = toStatus ?? impediment?.previous_status ?? "backlog";
  const needsMinutes = target === "done";
  const parsedMinutes = parseMinutesInput(minutes);
  const valid = !needsMinutes || (parsedMinutes != null && parsedMinutes > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" /> Resolver impedimento
          </DialogTitle>
          <DialogDescription>
            "{taskTitle}" volta para <strong>{statusNames[target] ?? target}</strong>.
          </DialogDescription>
        </DialogHeader>

        {impediment && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <div className="text-xs font-medium text-destructive">
              {impedimentCategoryLabel(impediment.category)} · {blockedForLabel(impediment.created_at)}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{impediment.justification}</p>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="imp-note">Como foi resolvido? (opcional)</Label>
            <Textarea
              id="imp-note"
              rows={2}
              maxLength={JUSTIFICATION_MAX}
              placeholder="Ex: O João liberou o acesso hoje de manhã."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {needsMinutes && (
            <div className="space-y-2">
              <Label htmlFor="imp-minutes">Minutos gastos</Label>
              <MinutesInput id="imp-minutes" value={minutes} onChange={setMinutes} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button
            disabled={!valid || loading}
            onClick={() => onConfirm({ note, actualMinutes: needsMinutes ? parsedMinutes ?? undefined : undefined })}
          >
            {loading ? "Salvando..." : "Resolver"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Janela "Criar demanda" para um impedimento que já está aberto. */
export function CreateDemandDialog({
  open,
  taskTitle,
  members,
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskTitle: string;
  members: DemandMember[];
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (demand: DemandDraft) => void;
}) {
  const [assigneeId, setAssigneeId] = useState("");
  const [title, setTitle] = useState("");

  useEffect(() => {
    if (open) {
      setAssigneeId("");
      setTitle(defaultDemandTitle(taskTitle));
    }
  }, [open, taskTitle]);

  const valid = !!assigneeId && title.trim().length >= 3;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" /> Criar demanda
          </DialogTitle>
          <DialogDescription>Uma tarefa para alguém resolver o que impede "{taskTitle}".</DialogDescription>
        </DialogHeader>
        {members.length ? (
          <DemandFields members={members} assigneeId={assigneeId} onAssignee={setAssigneeId} title={title} onTitle={setTitle} />
        ) : (
          <p className="text-sm text-muted-foreground">Este projeto não tem membros para receber a demanda.</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button disabled={!valid || loading} onClick={() => onConfirm({ assigneeId, title: title.trim() })}>
            {loading ? "Criando..." : "Criar demanda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
