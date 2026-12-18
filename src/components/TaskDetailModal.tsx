import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  User,
  Clock,
  Mountain,
  Pencil,
  MoreVertical,
  Trash2,
  Check,
  X,
  AlignLeft,
  SlidersHorizontal,
  Link2,
  Tag,
  FolderKanban,
  CalendarCheck,
  ChevronsUp,
  CalendarDays,
  ArrowDown,
  CircleDot,
  CheckCircle2,
  GitBranch,
  RotateCcw,
  Timer,
  TimerOff,
  ArrowRightLeft,
} from "lucide-react";
import { branchName, taskKey } from "@/lib/task-key";
import { formatMinutes, workedMinutes } from "@/lib/work-time";
import { fetchTaskClock } from "@/lib/task-clock";
import { ClockToggle, TimeSpentLines } from "@/components/TaskClockHint";
import { useClockMinutes } from "@/hooks/useClockMinutes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useProfileMap } from "@/hooks/useProfiles";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { QA_ONLY_MESSAGE, useIsQa } from "@/hooks/useIsQa";
import {
  priorityLabels,
  priorityColors,
  statusLabels,
  statusOrder,
  statusBadgeColors,
  difficultyLabels,
  taskTypes,
  taskTypeColors,
} from "@/lib/task-constants";
import { TaskActivityLog } from "./TaskActivityLog";
import { TaskComments } from "./TaskComments";
import { DemandUnblocks, TaskImpediments } from "./TaskImpediments";
import { ClosedWeekNotice } from "./ClosedWeekNotice";
import { useImpedimentActions } from "@/hooks/useImpedimentActions";
import { useMoveToSprint } from "@/hooks/useMoveToSprint";
import { fetchImpedimentHistory, fetchLinkedTasks, fetchUnblockedByDemand } from "@/lib/impediments";
import { TaskAttachments } from "./TaskAttachments";
import { CompleteTaskDialog } from "./CompleteTaskDialog";
import { QaBriefView } from "./qa/QaBriefView";
import { SendToTestDialog } from "./qa/SendToTestDialog";
import { qaAnswers, readQaBrief, type QaBrief } from "@/lib/qa-brief";
import { notifyError } from "@/lib/errors";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import { planOf, planText, type PlanTask } from "@/lib/plan-origin";
import { MAX_TOP } from "@/lib/urgency";
import { HalfBar, HalfRing } from "@/components/qa/PartialDoneBadge";
import { SelfTestBadge } from "@/components/qa/SelfTestBadge";
import { sentToTestMessage, waitsForQa } from "@/lib/qa";

interface Task {
  id: string;
  title: string;
  project_id?: string | null;
  sprint_id?: string | null;
  description: string | null;
  status: string;
  priority: string;
  difficulty_level: string | null;
  task_type: string | null;
  /** "task" | "bug" (ausente antes da migration de bugs). */
  kind?: string | null;
  assignee_id: string | null;
  estimated_hours: number | null;
  estimated_minutes?: number | null;
  actual_hours: number | null;
  actual_minutes?: number | null;
  user_id: string;
}

interface RelatedTask {
  id: string;
  title: string;
  status: string;
}

interface TaskMeta {
  created_at: string | null;
  updated_at: string | null;
  due_date: string | null;
  project_name: string | null;
  /** Chave legível (PC-12); null antes da migration da Onda 1. */
  task_key: string | null;
  started_at: string | null;
  completed_at: string | null;
  carry_over_count: number;
  qa_reject_count: number;
  qa_last_reject_reason: string | null;
  qa_brief: QaBrief;
  /** Quem testa em Testando: "qa" ou "self" (teste próprio). */
  test_mode: string;
  dependency: RelatedTask | null;
  dependents: RelatedTask[];
  /** Origem e prioridade no topo; null antes da migration 20270107000000. */
  plan: PlanTask | null;
  is_top: boolean;
}

/* ---------- helpers ---------- */

function copyText(text: string, message: string) {
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(message, { description: text, duration: 2000 }))
    .catch(() => toast.error("Não foi possível copiar."));
}

/** Do início ao fim (ou até agora): "3 dias", "5 h", "menos de 1 h". */
function cycleLabel(startedAt: string, completedAt: string | null) {
  const ms = new Date(completedAt ?? Date.now()).getTime() - new Date(startedAt).getTime();
  const hours = ms / 3_600_000;
  if (hours < 1) return completedAt ? "menos de 1 h" : "começou agora";
  const text = hours < 24 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} dia${Math.round(hours / 24) > 1 ? "s" : ""}`;
  return completedAt ? text : `há ${text}`;
}

function relativeTime(iso?: string | null) {
  if (!iso) return null;
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  const m = Math.round(d / 30);
  return `há ${m} ${m === 1 ? "mês" : "meses"}`;
}

function shortName(email?: string | null) {
  if (!email) return "Desconhecido";
  return email.split("@")[0];
}

function SectionCard({
  icon: Icon,
  title,
  action,
  children,
  className,
}: {
  icon: React.ElementType;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-border bg-muted/30 p-4",
        className
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Icon className="h-4 w-4 text-muted-foreground" />
          {title}
        </h4>
        {action}
      </header>
      {children}
    </section>
  );
}

function DetailRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ElementType;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[150px_1fr] sm:items-center sm:gap-3">
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const controlClass =
  "h-9 rounded-lg border-border/70 bg-background text-sm shadow-none transition-opacity duration-200 ease-out " +
  "hover:border-border focus:ring-2 focus:ring-primary/25 focus:border-primary focus:ring-offset-0";

function RelatedTaskRow({
  item,
  onSelect,
}: {
  item: RelatedTask;
  onSelect?: (id: string) => void;
}) {
  const done = item.status === "done";
  return (
    <button
      type="button"
      onClick={() => onSelect?.(item.id)}
      className="group flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors duration-200 hover:border-border/60 hover:bg-background"
    >
      {done ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
      ) : (
        <CircleDot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm group-hover:text-primary">{item.title}</span>
      <span
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
          statusBadgeColors[item.status]
        )}
      >
        {statusLabels[item.status] ?? item.status}
      </span>
    </button>
  );
}

/* ---------- component ---------- */

export function TaskDetailModal({
  task,
  open,
  onOpenChange,
  profiles,
  canEdit,
  canComplete,
  onUpdated,
  onDeleted,
  onOpenTask,
  queryKey,
}: {
  task: Task | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  profiles: { id: string; email: string | null }[];
  canEdit: boolean;
  canComplete: boolean;
  onUpdated?: () => void;
  onDeleted?: () => void;
  /** Abre outra tarefa do projeto (links entre tarefa impedida e demanda). */
  onOpenTask?: (id: string) => void;
  queryKey: readonly unknown[];
}) {
  const qc = useQueryClient();
  const profileMap = useProfileMap();

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [completeDialogOpen, setCompleteDialogOpen] = useState(false);
  const [testingDialogOpen, setTestingDialogOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const { data: isAdmin } = useIsAdmin();
  const { data: isQa } = useIsQa();

  // Trocar de tarefa fecha as edições abertas.
  const taskId = task?.id;
  useEffect(() => {
    setEditingTitle(false);
    setEditingDesc(false);
  }, [taskId]);

  // Fora de edição, os rascunhos acompanham a tarefa: se ela mudar (outra pessoa editou,
  // refetch), a próxima edição começa do valor atual, não de um valor antigo.
  const taskTitle = task?.title ?? "";
  const taskDescription = task?.description ?? "";
  useEffect(() => {
    if (!editingTitle) setTitleDraft(taskTitle);
  }, [taskTitle, editingTitle]);
  useEffect(() => {
    if (!editingDesc) setDescDraft(taskDescription);
  }, [taskDescription, editingDesc]);

  const { data: meta } = useQuery<TaskMeta | null>({
    queryKey: ["task-meta", task?.id],
    enabled: !!task?.id && open,
    queryFn: async () => {
      const { data: row, error } = await supabase.from("roadmap_items")
        // "*": funciona antes e depois da migration da Onda 1 (chave e datas do fluxo).
        .select("*")
        .eq("id", task!.id)
        .maybeSingle();
      if (error) throw error;
      if (!row) return null;

      const [projectRes, depRes, dependentsRes] = await Promise.all([
        row.project_id
          ? supabase.from("projects").select("*").eq("id", row.project_id).maybeSingle()
          : Promise.resolve({ data: null }),
        row.depends_on_task_id
          ? supabase.from("roadmap_items")
              .select("id, title, status")
              .eq("id", row.depends_on_task_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.from("roadmap_items")
          .select("id, title, status")
          .eq("depends_on_task_id", task!.id)
          .order("created_at", { ascending: true }),
      ]);

      return {
        created_at: row.created_at ?? null,
        updated_at: row.updated_at ?? null,
        due_date: row.due_date ?? null,
        project_name: projectRes?.data?.name ?? null,
        task_key: taskKey(projectRes?.data?.task_prefix, row.task_number),
        started_at: row.started_at ?? null,
        completed_at: row.completed_at ?? null,
        carry_over_count: row.carry_over_count ?? 0,
        qa_reject_count: row.qa_reject_count ?? 0,
        qa_last_reject_reason: row.qa_last_reject_reason ?? null,
        qa_brief: readQaBrief(row.qa_brief),
        test_mode: row.test_mode ?? "qa",
        dependency: (depRes?.data as RelatedTask) ?? null,
        dependents: (dependentsRes?.data ?? []) as RelatedTask[],
        plan: row.plan_origin === undefined ? null : row,
        is_top: !!row.is_top,
      };
    },
  });

  const saved = () => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ["task-meta", task?.id] });
    qc.invalidateQueries({ queryKey: ["task-events"] });
    qc.invalidateQueries({ queryKey: ["done-today"] });
    qc.invalidateQueries({ queryKey: ["task-clock-minutes"] });
    qc.invalidateQueries({ queryKey: ["qa-tasks"] });
    onUpdated?.();
    toast.success("Salvo", { duration: 1500 });
  };

  const patchMutation = useMutation({
    mutationFn: async (patch: TablesUpdate<"roadmap_items">) => {
      const { error } = await supabase.from("roadmap_items").update(patch).eq("id", task!.id);
      if (error) throw error;
    },
    onSuccess: () => saved(),
    onError: (err) => notifyError(err),
  });

  // O relógio do tempo gasto: conta em Fazendo e se atualiza a cada minuto com a janela aberta.
  const { data: clock } = useQuery({
    queryKey: ["task-clock", task?.id, task?.status],
    queryFn: () => fetchTaskClock(task!.id),
    enabled: !!task?.id && open && task.status === "in_progress",
    staleTime: 0,
    refetchInterval: 60_000,
  });

  // Total do relógio, só como referência ao lado do tempo informado.
  const { data: clockMinutes } = useClockMinutes(task?.id, open);

  // Só o Admin corrige se foi planejada; fica registrado quem corrigiu e quando.
  const planMutation = useMutation({
    mutationFn: async (planned: boolean) => {
      const { error } = await supabase.rpc("set_task_plan_origin", { _item_id: task!.id, _planned: planned });
      if (error) throw error;
    },
    onSuccess: () => saved(),
    onError: (err) => notifyError(err),
  });

  // "Urgente": acima de tudo nas listas do time. Passar de 3 por projeto tira o sentido, então avisa.
  const topMutation = useMutation({
    mutationFn: async (top: boolean) => {
      const { error } = await supabase.rpc("set_task_top", { _item_id: task!.id, _top: top });
      if (error) throw error;
      if (!top || !task!.project_id) return 0;
      const { count } = await supabase
        .from("roadmap_items")
        .select("id", { count: "exact", head: true })
        .eq("project_id", task!.project_id)
        .eq("is_top", true)
        .neq("status", "done");
      return count ?? 0;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      saved();
      if (count > MAX_TOP)
        toast.warning(`Este projeto já tem ${count} urgentes`, {
          description: "Com muitas urgentes, o time perde o que vem primeiro. Vale tirar alguma.",
          duration: 8000,
        });
    },
    onError: (err) => notifyError(err),
  });

  // Impedimentos: histórico da tarefa e as janelas de sinalizar/resolver.
  const { data: impedimentHistory = [] } = useQuery({
    queryKey: ["impediment-history", task?.id],
    queryFn: () => fetchImpedimentHistory(task!.id),
    enabled: !!task?.id && open,
  });
  const openImpediment = impedimentHistory.find((i) => !i.resolved_at) ?? null;
  const demandIds = impedimentHistory.map((i) => i.demand_task_id).filter(Boolean) as string[];
  const { data: demandTasks = new Map() } = useQuery({
    queryKey: ["impediment-demands", demandIds.join(",")],
    queryFn: () => fetchLinkedTasks(demandIds),
    enabled: open && demandIds.length > 0,
  });
  // Se esta tarefa é a demanda de algum impedimento: quais tarefas ela destrava.
  const { data: unblocks = [] } = useQuery({
    queryKey: ["unblocked-by-demand", task?.id],
    queryFn: () => fetchUnblockedByDemand(task!.id),
    enabled: !!task?.id && open,
  });
  const sprintMove = useMoveToSprint({
    onMoved: () => {
      qc.invalidateQueries({ queryKey });
      onUpdated?.();
    },
  });
  const impediments = useImpedimentActions({
    members: profiles.map((p) => ({ id: p.id, label: profileMap.get(p.id) ?? p.email ?? "Sem nome" })),
    onChanged: () => {
      qc.invalidateQueries({ queryKey });
      onUpdated?.();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", task!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.setQueryData<{ id: string }[]>(queryKey, (items) =>
        items?.filter((item) => item.id !== task?.id) ?? []
      );
      qc.invalidateQueries({ queryKey });
      toast.success("Tarefa excluída");
      onDeleted?.();
      onOpenChange(false);
    },
    onError: (err) => notifyError(err),
  });

  if (!task) return null;

  const handleStatusChange = (v: string) => {
    // Quem aprova o que está em Testando é o QA (ou Admin).
    if (v === "done" && waitsForQa({ status: task.status, test_mode: meta?.test_mode }, !!isAdmin, !!isQa)) {
      toast.error(QA_ONLY_MESSAGE);
      return;
    }
    // Entrar em Impedida pede a justificativa; sair dela resolve o impedimento.
    if (v === "blocked") {
      impediments.startBlock(task);
      return;
    }
    if (task.status === "blocked") {
      if (v === "done" && !canComplete) {
        toast.error("Apenas o criador da tarefa, do projeto ou da sprint pode concluí-la.");
        return;
      }
      impediments.startResolve(task, openImpediment, v);
      return;
    }
    if (v === "done") {
      if (!canComplete) {
        toast.error("Apenas o criador da tarefa, do projeto ou da sprint pode concluí-la.");
        return;
      }
      setCompleteDialogOpen(true);
      return;
    }
    // Testando pede as respostas para o QA e os minutos gastos.
    if (v === "testing") {
      setTestingDialogOpen(true);
      return;
    }
    patchMutation.mutate({ status: v });
  };

  const creator = shortName(profileMap.get(task.user_id));
  const createdAgo = relativeTime(meta?.created_at);
  const updatedAgo = relativeTime(meta?.updated_at);
  const planOrigin = planOf(meta?.plan ?? {}) ?? "before";
  const dependency = meta?.dependency ?? null;
  const dependents = meta?.dependents ?? [];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[680px] max-h-[90vh] p-0 flex flex-col gap-0 rounded-xl border-border/70 overflow-hidden">
          {/* ---------- Header ---------- */}
          <DialogHeader className="space-y-3 border-b border-border px-6 py-5">
            <div className="flex items-start gap-2">
              {editingTitle ? (
                <div className="flex flex-1 items-center gap-2">
                  <Input
                    autoFocus
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (titleDraft.trim()) {
                          patchMutation.mutate({ title: titleDraft.trim() });
                          setEditingTitle(false);
                        }
                      } else if (e.key === "Escape") {
                        setTitleDraft(task.title);
                        setEditingTitle(false);
                      }
                    }}
                    className={cn(controlClass, "h-10 text-lg font-semibold")}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    onClick={() => {
                      if (titleDraft.trim()) {
                        patchMutation.mutate({ title: titleDraft.trim() });
                        setEditingTitle(false);
                      }
                    }}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    onClick={() => {
                      setTitleDraft(task.title);
                      setEditingTitle(false);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <DialogTitle
                  className={cn(
                    "group flex flex-1 items-start gap-2 pr-8 text-xl font-semibold leading-tight tracking-tight break-words",
                    canEdit && "cursor-text transition-colors hover:text-primary"
                  )}
                  onClick={() => canEdit && setEditingTitle(true)}
                >
                  <span className="flex-1">{task.title}</span>
                  {canEdit && (
                    <Pencil className="mt-1.5 h-4 w-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-50" />
                  )}
                </DialogTitle>
              )}
            </div>

            {/* Badges abaixo do título */}
            <div className="flex items-start gap-2 pr-8">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {meta?.task_key && (
                <div className="inline-flex h-7 items-center overflow-hidden rounded-full border border-border text-xs">
                  <button
                    type="button"
                    onClick={() => copyText(meta.task_key!, "Chave copiada")}
                    className="h-full px-2.5 font-mono font-medium transition-colors hover:bg-muted"
                    title="Copiar a chave"
                  >
                    {meta.task_key}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(branchName(meta.task_key!, task.title), "Nome da branch copiado")}
                    className="flex h-full items-center border-l border-border px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    title={`Copiar nome da branch: ${branchName(meta.task_key, task.title)}`}
                    aria-label="Copiar nome da branch"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {meta?.plan && isAdmin && task.status !== "done" ? (
                <button
                  type="button"
                  aria-pressed={meta.is_top}
                  disabled={topMutation.isPending}
                  onClick={() => topMutation.mutate(!meta.is_top)}
                  title={meta.is_top ? "Tirar de Urgente" : "Colocar acima de tudo nas listas do time"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                    meta.is_top
                      ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      : "border border-dashed text-muted-foreground hover:border-destructive/60 hover:text-destructive"
                  )}
                >
                  <ChevronsUp className="h-3.5 w-3.5" aria-hidden /> Urgente
                </button>
              ) : (
                <TopBadge task={{ status: task.status, is_top: meta?.is_top }} className="h-7 px-2.5" />
              )}
              <Select
                value={task.priority}
                onValueChange={(v) => patchMutation.mutate({ priority: v })}
                disabled={!canEdit}
              >
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium shadow-none transition-opacity duration-200 hover:opacity-90 focus:ring-0 focus:ring-offset-0",
                    priorityColors[task.priority]
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(priorityLabels).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={task.status} onValueChange={handleStatusChange} disabled={!canEdit}>
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium shadow-none transition-opacity duration-200 hover:opacity-90 focus:ring-0 focus:ring-offset-0",
                    statusBadgeColors[task.status]
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOrder.map((k) => (
                    <SelectItem key={k} value={k} disabled={k === "done" && (!canComplete || waitsForQa({ status: task.status, test_mode: meta?.test_mode }, !!isAdmin, !!isQa))}>
                      {statusLabels[k]}
                    </SelectItem>
                  ))}
                  <SelectItem value="blocked" disabled={task.status === "done"}>
                    {statusLabels.blocked}
                  </SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={task.kind === "bug" ? "bug" : "task"}
                onValueChange={(v) => patchMutation.mutate({ kind: v })}
                disabled={!canEdit}
              >
                <SelectTrigger
                  aria-label="Tarefa ou bug"
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium shadow-none transition-opacity duration-200 hover:opacity-90 focus:ring-0 focus:ring-offset-0",
                    task.kind === "bug" ? "border border-destructive/30 bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="task">Tarefa</SelectItem>
                  <SelectItem value="bug">Bug</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={task.task_type ?? "none"}
                onValueChange={(v) => patchMutation.mutate({ task_type: v === "none" ? null : v })}
                disabled={!canEdit}
              >
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium shadow-none transition-opacity duration-200 hover:opacity-90 focus:ring-0 focus:ring-offset-0",
                    task.task_type
                      ? taskTypeColors[task.task_type]
                      : "border border-dashed bg-muted text-muted-foreground"
                  )}
                >
                  <SelectValue placeholder="Área" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem área</SelectItem>
                  {taskTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              </div>
              <div className="shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Mais ações">
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Ações</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {task.project_id && task.status !== "done" && (
                      <DropdownMenuItem disabled={!canEdit} onClick={() => sprintMove.startMove(task)}>
                        <ArrowRightLeft className="mr-2 h-4 w-4" />
                        {task.sprint_id ? "Mover para outra sprint" : "Planejar na sprint"}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      disabled={!canEdit}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Excluir tarefa
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Metadados */}
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
              <span>
                Criada por <span className="font-medium text-foreground">{creator}</span>
              </span>
              {createdAgo && (
                <>
                  <span aria-hidden>·</span>
                  <span>{createdAgo}</span>
                </>
              )}
              {updatedAgo && (
                <>
                  <span aria-hidden>·</span>
                  <span>Atualizada {updatedAgo}</span>
                </>
              )}
            </p>
          </DialogHeader>

          {/* ---------- Body ---------- */}
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
            {task.status === "testing" && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                <div className="flex items-start gap-3">
                  <HalfRing size={22} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary">
                      Parcialmente concluída
                      {meta?.test_mode === "self" && <SelfTestBadge />}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {meta?.test_mode === "self"
                        ? "Quem testa é a própria pessoa. Deu tudo certo? Mude para Concluído. Não conseguiu testar? Passe para o QA."
                        : "Você já entregou. Falta o QA testar; quando ele aprovar, fica 100% concluída."}
                    </p>
                    {meta?.test_mode === "self" && canEdit && (
                      <Button variant="outline" size="sm" className="mt-2" onClick={() => setHandoffOpen(true)}>
                        Passar para o QA
                      </Button>
                    )}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-primary">50%</span>
                </div>
                <HalfBar className="mt-3 h-1.5 rounded-full" />
              </div>
            )}
            {task.status === "done" && meta?.test_mode === "self" && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <SelfTestBadge done /> Concluída sem passar pelo QA.
              </p>
            )}
            {task.status !== "testing" && task.status !== "done" && (meta?.qa_reject_count ?? 0) > 0 && meta?.qa_last_reject_reason && (
              <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
                <p className="text-sm font-semibold text-warning">
                  Reprovada no teste
                  <span className="ml-2 text-xs font-medium">Reprovada {meta?.qa_reject_count}x</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">{meta?.qa_last_reject_reason}</p>
              </div>
            )}
            {meta && qaAnswers(meta.qa_brief).length > 0 && (
              <details className="rounded-lg border border-border bg-muted/30 p-3 text-sm" open={task.status === "testing"}>
                <summary className="cursor-pointer font-semibold">Como testar</summary>
                <QaBriefView brief={meta.qa_brief} className="mt-3" />
              </details>
            )}
            <ClosedWeekNotice
              task={task}
              onAdjusted={() => {
                qc.invalidateQueries({ queryKey });
                onUpdated?.();
              }}
            />
            {/* 1. Descrição */}
            <SectionCard
              icon={AlignLeft}
              title="Descrição"
              action={
                canEdit && !editingDesc ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-xs transition-colors duration-200"
                    onClick={() => setEditingDesc(true)}
                  >
                    <Pencil className="h-3 w-3" /> Editar
                  </Button>
                ) : null
              }
            >
              {editingDesc ? (
                <div className="space-y-2">
                  <Textarea
                    autoFocus
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    rows={5}
                    placeholder="Adicione detalhes, critérios de aceite..."
                    className="min-h-[130px] rounded-lg border-border/70 bg-background shadow-none transition-opacity duration-200 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:ring-offset-0"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDescDraft(task.description ?? "");
                        setEditingDesc(false);
                      }}
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1.5 transition-opacity duration-200"
                      onClick={() => {
                        patchMutation.mutate({ description: descDraft });
                        setEditingDesc(false);
                      }}
                    >
                      <Check className="h-3.5 w-3.5" /> Salvar
                    </Button>
                  </div>
                </div>
              ) : (
                <p
                  className={cn(
                    "min-h-[64px] whitespace-pre-wrap break-words rounded-lg bg-background/60 p-3.5 text-[15px] leading-relaxed",
                    !task.description && "italic text-muted-foreground"
                  )}
                >
                  {task.description || "Nenhuma descrição."}
                </p>
              )}
            </SectionCard>

            {/* 2. Detalhes */}
            <SectionCard icon={SlidersHorizontal} title="Detalhes">
              <div className="space-y-3">
                <DetailRow icon={User} label="Responsável">
                  <Select
                    value={task.assignee_id ?? "none"}
                    onValueChange={(v) =>
                      patchMutation.mutate({ assignee_id: v === "none" ? null : v })
                    }
                    disabled={!canEdit}
                  >
                    <SelectTrigger className={controlClass}>
                      <SelectValue placeholder="Não atribuído" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não atribuído</SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {profileMap.get(p.id) ?? p.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DetailRow>




                <DetailRow icon={Mountain} label="Dificuldade">
                  <Select
                    value={task.difficulty_level ?? "medium"}
                    onValueChange={(v) => patchMutation.mutate({ difficulty_level: v })}
                    disabled={!canEdit}
                  >
                    <SelectTrigger className={controlClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(difficultyLabels).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DetailRow>

                {(workedMinutes(task) != null || !!clockMinutes) && (
                  <DetailRow icon={Clock} label="Tempo gasto">
                    <TimeSpentLines informed={workedMinutes(task)} clock={clockMinutes} className="text-[15px]" />
                  </DetailRow>
                )}

                <DetailRow icon={Tag} label="Área">
                  <span className="text-[15px]">
                    {task.kind === "bug" && <span className="mr-1.5 font-medium text-destructive">Bug ·</span>}
                    {task.task_type ?? <span className="text-muted-foreground">Sem área</span>}
                  </span>
                </DetailRow>

                {meta?.project_name && (
                  <DetailRow icon={FolderKanban} label="Projeto">
                    <span className="truncate text-[15px]">{meta.project_name}</span>
                  </DetailRow>
                )}

                {meta?.plan && (
                  <DetailRow icon={CalendarCheck} label="Planning">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <PlanBadge task={meta.plan} origin={planOrigin} className="text-[13px]" />
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-muted-foreground"
                          disabled={planMutation.isPending}
                          onClick={() => planMutation.mutate(planOrigin !== "planned")}
                        >
                          {planOrigin === "planned" ? "Marcar como não planejada" : "Marcar como planejada"}
                        </Button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {planText(planOrigin, {
                        createdAt: meta.plan.created_at,
                        createdBy: creator,
                        setAt: meta.plan.plan_set_at,
                        setBy: meta.plan.plan_set_by ? shortName(profileMap.get(meta.plan.plan_set_by)) : null,
                      })}
                    </p>
                  </DetailRow>
                )}

                {meta?.due_date && (
                  <DetailRow icon={CalendarDays} label="Prazo">
                    <span className="text-[15px]">
                      {new Date(meta.due_date).toLocaleDateString("pt-BR")}
                    </span>
                  </DetailRow>
                )}

                {meta?.started_at && (
                  <DetailRow icon={Timer} label={meta.completed_at ? "Tempo de ciclo" : "Em andamento"}>
                    <span className="text-[15px]" title={`Começou em ${new Date(meta.started_at).toLocaleString("pt-BR")}`}>
                      {cycleLabel(meta.started_at, meta.completed_at)}
                    </span>
                  </DetailRow>
                )}

                {task.status === "in_progress" && clock && (
                  <DetailRow icon={clock.running_since ? Timer : TimerOff} label="Relógio">
                    <div className="flex flex-wrap items-center gap-2 text-[15px]">
                      <span>
                        {clock.running_since ? "Contando" : "Parado"}
                        {clock.minutes > 0 && ` · ${formatMinutes(clock.minutes)}`}
                      </span>
                      {clock.can_control && (
                        <ClockToggle
                          taskId={task.id}
                          title={task.title}
                          running={!!clock.running_since}
                          onChanged={() => {
                            qc.invalidateQueries({ queryKey });
                            onUpdated?.();
                          }}
                        />
                      )}
                    </div>
                  </DetailRow>
                )}

                {!!meta?.carry_over_count && (
                  <DetailRow icon={RotateCcw} label="Sobrou">
                    <span className="text-[15px]">
                      de {meta.carry_over_count} sprint{meta.carry_over_count > 1 ? "s" : ""}
                    </span>
                  </DetailRow>
                )}
              </div>
            </SectionCard>

            {/* Impedimentos (aberto + histórico) */}
            <TaskImpediments
              history={impedimentHistory}
              status={task.status}
              canEdit={canEdit}
              onBlock={() => impediments.startBlock(task)}
              onResolve={(imp) => impediments.startResolve(task, imp)}
              demandTasks={demandTasks}
              canCreateDemand={impediments.canCreateDemand}
              onCreateDemand={() => impediments.startDemand(task)}
              onOpenTask={onOpenTask}
            />

            {unblocks.length > 0 && <DemandUnblocks rows={unblocks} onOpenTask={onOpenTask} />}

            {/* 3. Dependências */}
            <SectionCard icon={Link2} title="Dependências">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <p className="text-[13px] font-medium text-muted-foreground">
                    Esta tarefa depende de
                  </p>
                  {dependency ? (
                    <RelatedTaskRow item={dependency} />
                  ) : (
                    <p className="px-2 text-sm text-muted-foreground">Nenhuma dependência.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[13px] font-medium text-muted-foreground">
                    Esta tarefa desbloqueia
                  </p>
                  {dependents.length > 0 ? (
                    <div className="space-y-0.5">
                      {dependents.map((d) => (
                        <RelatedTaskRow key={d.id} item={d} />
                      ))}
                    </div>
                  ) : (
                    <p className="px-2 text-sm text-muted-foreground">
                      Nenhuma tarefa depende desta.
                    </p>
                  )}
                </div>

                {(dependency || dependents.length > 0) && (
                  <div className="flex flex-col items-start gap-0.5 rounded-lg border border-dashed border-border/60 p-3 text-xs text-muted-foreground">
                    {dependency && (
                      <>
                        <span className="truncate">{dependency.title}</span>
                        <ArrowDown className="h-3 w-3 opacity-50" />
                      </>
                    )}
                    <span className="font-medium text-foreground">Esta tarefa</span>
                    {dependents.slice(0, 3).map((d) => (
                      <span key={d.id} className="flex flex-col">
                        <ArrowDown className="h-3 w-3 opacity-50" />
                        <span className="truncate">{d.title}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </SectionCard>

            {/* 4. Anexos / 5. Histórico / 6. Comentários */}
            <TaskAttachments taskId={task.id} canEdit={canEdit} />
            <TaskActivityLog taskId={task.id} />
            <TaskComments taskId={task.id} />
          </div>
        </DialogContent>
      </Dialog>

      {impediments.dialogs}
      {sprintMove.dialog}

      <CompleteTaskDialog
        open={completeDialogOpen}
        taskId={task.id}
        taskTitle={task.title}
        loading={patchMutation.isPending}
        onOpenChange={setCompleteDialogOpen}
        onConfirm={(minutes) => {
          patchMutation.mutate(
            { status: "done", actual_minutes: minutes },
            { onSuccess: () => setCompleteDialogOpen(false) }
          );
        }}
      />

      <SendToTestDialog
        task={testingDialogOpen || handoffOpen ? task : null}
        handoff={handoffOpen}
        loading={patchMutation.isPending}
        onClose={() => {
          setTestingDialogOpen(false);
          setHandoffOpen(false);
        }}
        onConfirm={(patch) =>
          patchMutation.mutate(patch, {
            onSuccess: () => {
              setTestingDialogOpen(false);
              setHandoffOpen(false);
              toast.success(sentToTestMessage(patch.test_mode));
            },
          })
        }
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir tarefa?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Comentários, anexos e histórico também serão removidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
