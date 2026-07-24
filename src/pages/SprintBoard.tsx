import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  ArrowLeft,
  Clock,
  User,
  Gauge,
  MoreVertical,
  Pencil,
  Trash2,
  CheckCircle2,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { TaskActivityLog } from "@/components/TaskActivityLog";
import { TaskAttachment } from "@/components/TaskAttachment";
import { useProfileMap } from "@/hooks/useProfiles";

const statusLabels: Record<string, string> = {
  backlog: "A Fazer",
  in_progress: "Fazendo",
  testing: "Testando",
  done: "Concluído",
};
const priorityLabels: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  critical: "Crítica",
};
const priorityColors: Record<string, string> = {
  low: "bg-secondary text-secondary-foreground",
  medium: "bg-primary/10 text-primary",
  high: "bg-warning/10 text-warning",
  critical: "bg-destructive/10 text-destructive",
};
const difficultyLabels: Record<string, string> = {
  easy: "Fácil",
  medium: "Médio",
  hard: "Difícil",
};
const taskTypes = ["BE", "FE", "DB", "N8N"] as const;
const taskTypeColors: Record<string, string> = {
  BE: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30",
  FE: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30",
  DB: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30",
  N8N: "bg-pink-500/15 text-pink-600 dark:text-pink-400 border border-pink-500/30",
};
const kanbanColumns = [
  { key: "backlog", label: "A Fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Fazendo", colorClass: "bg-blue-500" },
  { key: "testing", label: "Testando", colorClass: "bg-warning" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

export default function SprintBoard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const sprintId = searchParams.get("sprint");

  const profileMap = useProfileMap();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [editingTask, setEditingTask] = useState<any>(null);
  const [editingSprint, setEditingSprint] = useState<any>(null);
  const [donePeriod, setDonePeriod] = useState<"all" | "today" | "week">("all");
  const [doneLimit, setDoneLimit] = useState(15);
  const [newItem, setNewItem] = useState({
    title: "",
    description: "",
    status: "backlog",
    priority: "medium",
    difficulty_level: "medium",
    estimated_hours: "",
    assignee_id: "none",
    task_type: "none",
  });

  const { data: sprint } = useQuery({
    queryKey: ["sprint", sprintId],
    queryFn: async () => {
      if (!sprintId) return null;
      const { data } = await supabase.from("sprints").select("*").eq("id", sprintId).single();
      return data;
    },
    enabled: !!sprintId,
  });

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data } = await supabase.from("projects").select("id, user_id").eq("id", projectId).single();
      return data;
    },
    enabled: !!projectId,
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles"],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, email");
      return data || [];
    },
  });

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items", sprintId],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("sprint_id", sprintId!)
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!sprintId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const { error } = await supabase.from("roadmap_items").insert({
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        difficulty_level: data.difficulty_level,
        task_type: data.task_type === "none" ? null : data.task_type,
        project_id: projectId,
        sprint_id: sprintId,
        user_id: user!.id,
        assignee_id: data.assignee_id === "none" ? null : data.assignee_id,
        estimated_hours: data.estimated_hours ? parseFloat(data.estimated_hours) : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      setDialogOpen(false);
      toast.success("Tarefa adicionada!");
      setNewItem({
        title: "",
        description: "",
        status: "backlog",
        priority: "medium",
        difficulty_level: "medium",
        estimated_hours: "",
        assignee_id: "none",
        task_type: "none",
      });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
      const { error } = await supabase
        .from("roadmap_items")
        .update({
          title: data.title,
          description: data.description,
          priority: data.priority,
          difficulty_level: data.difficulty_level,
          task_type: !data.task_type || data.task_type === "none" ? null : data.task_type,
          assignee_id: data.assignee_id === "none" ? null : data.assignee_id,
          estimated_hours: data.estimated_hours ? parseFloat(data.estimated_hours) : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      setEditingTask(null);
      toast.success("Tarefa atualizada!");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("roadmap_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] }),
    onError: (err: any) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      toast.success("Tarefa excluída!");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const updateSprintMutation = useMutation({
    mutationFn: async (data: any) => {
      const { error } = await supabase
        .from("sprints")
        .update({
          title: data.title,
          goal: data.goal,
          start_date: data.start_date,
          end_date: data.end_date,
        })
        .eq("id", data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprint", sprintId] });
      setEditingSprint(null);
      toast.success("Sprint atualizada!");
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!sprintId || !projectId) {
    return (
      <AppLayout>
        <div className="p-8">Dados inválidos. Volte ao Dashboard.</div>
      </AppLayout>
    );
  }

  // Done column filtering (period + pagination) — non-done items pass through unchanged.
  const now = Date.now();
  const periodCutoff = donePeriod === "today"
    ? now - 24 * 60 * 60 * 1000
    : donePeriod === "week"
      ? now - 7 * 24 * 60 * 60 * 1000
      : 0;

  const doneItemsAll = items
    .filter((i) => i.status === "done")
    .filter((i) => periodCutoff === 0 || new Date(i.updated_at).getTime() >= periodCutoff)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  const doneVisible = doneItemsAll.slice(0, doneLimit);
  const doneVisibleIds = new Set(doneVisible.map((i) => i.id));

  const visibleItems = items.filter((i) => i.status !== "done" || doneVisibleIds.has(i.id));

  const columnCounts: Record<string, number> = {
    backlog: items.filter((i) => i.status === "backlog").length,
    in_progress: items.filter((i) => i.status === "in_progress").length,
    testing: items.filter((i) => i.status === "testing").length,
    done: doneItemsAll.length,
  };

  const kanbanItems: KanbanItem[] = visibleItems.map((item) => {
    const isCreator = user?.id === item.user_id;
    const isProjectOwner = !!user && !!project && user.id === project.user_id;
    const isSprintOwner = !!user && !!sprint && user.id === sprint.user_id;
    const canComplete = isCreator || isProjectOwner || isSprintOwner;
    return {
      id: item.id,
      title: item.title,
      subtitle: item.assignee_id ? profileMap.get(item.assignee_id) : "Sem responsável",
      badge: {
        label: priorityLabels[item.priority],
        className: priorityColors[item.priority],
      },
      tag: item.task_type
        ? { label: item.task_type, className: taskTypeColors[item.task_type] }
        : undefined,
      meta:
        item.estimated_hours || item.difficulty_level ? (
          <>
            {item.estimated_hours != null && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {item.estimated_hours}h
              </span>
            )}
            {item.difficulty_level && (
              <span className="inline-flex items-center gap-1">
                <Gauge className="h-3 w-3" />
                {difficultyLabels[item.difficulty_level]}
              </span>
            )}
          </>
        ) : undefined,
      userId: item.user_id,
      onClick: () => setSelectedTask(item),
      actions: (
        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 bg-popover z-50">
              <DropdownMenuLabel>Mover para</DropdownMenuLabel>
              {item.status !== "backlog" && (
                <DropdownMenuItem
                  onClick={() => handleStatusChange.mutate({ id: item.id, status: "backlog" })}
                >
                  A Fazer
                </DropdownMenuItem>
              )}
              {item.status !== "in_progress" && (
                <DropdownMenuItem
                  onClick={() => handleStatusChange.mutate({ id: item.id, status: "in_progress" })}
                >
                  Fazendo
                </DropdownMenuItem>
              )}
              {item.status !== "testing" && (
                <DropdownMenuItem
                  onClick={() => handleStatusChange.mutate({ id: item.id, status: "testing" })}
                >
                  Testando
                </DropdownMenuItem>
              )}
              {item.status !== "done" && (
                <DropdownMenuItem
                  onSelect={(e) => {
                    if (!canComplete) {
                      e.preventDefault();
                      toast.error("Apenas o criador da tarefa, do projeto ou da sprint pode concluí-la.");
                      return;
                    }
                    handleStatusChange.mutate({ id: item.id, status: "done" });
                  }}
                  className={!canComplete ? "opacity-50" : ""}
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" /> Concluído
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setEditingTask(item)}>
                <Pencil className="mr-2 h-4 w-4" /> Editar Tarefa
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => deleteMutation.mutate(item.id)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" /> Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    };
  });

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 p-4 sm:p-6">

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(`/sprints?project=${projectId}`)}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold truncate">
                  {sprint ? sprint.title : <Skeleton className="h-6 w-40" />}
                </h1>
                {sprint && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setEditingSprint(sprint)}
                  >
                    <Settings2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">Quadro de Processo</p>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" /> Adicionar Tarefa
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
              <DialogHeader>
                <DialogTitle>Tarefa da Sprint</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="space-y-2">
                  <Label>Título</Label>
                  <Input
                    value={newItem.title}
                    onChange={(e) => setNewItem({ ...newItem, title: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea
                    value={newItem.description}
                    onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                    rows={3}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Responsável</Label>
                    <Select
                      value={newItem.assignee_id}
                      onValueChange={(v) => setNewItem({ ...newItem, assignee_id: v })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não atribuído</SelectItem>
                        {profiles.map((p: any) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Tempo (Horas)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={newItem.estimated_hours}
                      onChange={(e) =>
                        setNewItem({ ...newItem, estimated_hours: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Prioridade</Label>
                    <Select
                      value={newItem.priority}
                      onValueChange={(v) => setNewItem({ ...newItem, priority: v })}
                    >
                      <SelectTrigger>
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
                  </div>
                  <div className="space-y-2">
                    <Label>Dificuldade</Label>
                    <Select
                      value={newItem.difficulty_level}
                      onValueChange={(v) => setNewItem({ ...newItem, difficulty_level: v })}
                    >
                      <SelectTrigger>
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
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Categoria</Label>
                  <Select
                    value={newItem.task_type}
                    onValueChange={(v) => setNewItem({ ...newItem, task_type: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem categoria</SelectItem>
                      {taskTypes.map((t) => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() => createMutation.mutate(newItem)}
                  disabled={!newItem.title}
                >
                  Salvar
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex-grow min-h-0">
          {!isLoading && items.length > 0 ? (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) =>
                items.find((i) => i.id === item.id)?.status ?? "backlog"
              }
              onStatusChange={() => {}}
              currentUserId={user?.id}
            />
          ) : isLoading ? (
            <div className="p-8 text-center">Carregando...</div>
          ) : (
            <div className="flex h-full items-center justify-center border-dashed border-2 rounded-xl">
              <p className="text-muted-foreground">O quadro da sprint está limpo.</p>
            </div>
          )}
        </div>

        {/* Backlog: tarefas concluídas nesta sprint */}
        <Collapsible defaultOpen className="rounded-xl border bg-card">
          <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 group">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <h3 className="font-semibold text-sm">Backlog da Sprint — Tarefas Concluídas</h3>
              <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                {items.filter((i) => i.status === "done").length}
              </span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="border-t divide-y">
              {items.filter((i) => i.status === "done").length === 0 ? (
                <div className="p-4 text-sm text-muted-foreground text-center">
                  Nenhuma tarefa concluída ainda.
                </div>
              ) : (
                items
                  .filter((i) => i.status === "done")
                  .map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedTask(item)}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {item.task_type && (
                            <span className={`shrink-0 px-1.5 py-0.5 text-[10px] font-bold rounded ${taskTypeColors[item.task_type]}`}>
                              {item.task_type}
                            </span>
                          )}
                          <p className="text-sm font-medium truncate">{item.title}</p>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                          <span className="flex items-center gap-1">
                            <User className="h-3 w-3" />
                            {item.assignee_id ? profileMap.get(item.assignee_id) : "Sem responsável"}
                          </span>
                          {item.estimated_hours && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {item.estimated_hours}h
                            </span>
                          )}
                          {item.difficulty_level && (
                            <span className="flex items-center gap-1">
                              <Gauge className="h-3 w-3" />
                              {difficultyLabels[item.difficulty_level]}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 text-[10px] rounded-full ${priorityColors[item.priority]}`}
                      >
                        {priorityLabels[item.priority]}
                      </span>
                    </div>
                  ))
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>

      {/* Detalhes */}
      <Dialog open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <DialogContent className="sm:max-w-[500px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-2">
              <span
                className={`px-2 py-0.5 text-xs rounded-full ${
                  selectedTask ? priorityColors[selectedTask.priority] : ""
                }`}
              >
                {selectedTask ? priorityLabels[selectedTask.priority] : ""}
              </span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-secondary text-secondary-foreground">
                {selectedTask ? statusLabels[selectedTask.status] : ""}
              </span>
              {selectedTask?.task_type && (
                <span className={`px-2 py-0.5 text-xs font-bold rounded ${taskTypeColors[selectedTask.task_type]}`}>
                  {selectedTask.task_type}
                </span>
              )}
            </div>
            <DialogTitle className="text-xl leading-tight break-words pr-6">
              {selectedTask?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <h4 className="text-sm font-semibold text-muted-foreground mb-1.5">Descrição</h4>
              <p className="text-sm bg-muted/20 p-3 rounded-lg border border-border/50 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">
                {selectedTask?.description || "Nenhuma descrição."}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-secondary/10 p-3 rounded-lg border border-border/50">
              <div className="flex items-center gap-2 overflow-hidden">
                <User className="h-4 w-4 shrink-0 text-primary/70" />
                <span className="text-muted-foreground shrink-0">Resp:</span>
                <span className="font-medium truncate">
                  {selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) : "Nenhum"}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Gauge className="h-4 w-4 text-primary/70" />
                <span className="text-muted-foreground">Dificuldade:</span>
                <span className="font-medium">
                  {selectedTask?.difficulty_level
                    ? difficultyLabels[selectedTask.difficulty_level]
                    : "—"}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Clock className="h-4 w-4 text-primary/70" />
                <span className="text-muted-foreground">Tempo:</span>
                <span className="font-medium">
                  {selectedTask?.estimated_hours ? `${selectedTask.estimated_hours}h` : "—"}
                </span>
              </div>
            </div>
            {selectedTask && (
              <TaskAttachment
                taskId={selectedTask.id}
                attachmentPath={selectedTask.attachment_path ?? null}
                canEdit={
                  user?.id === selectedTask.user_id ||
                  (!!project && user?.id === project.user_id) ||
                  (!!sprint && user?.id === sprint.user_id)
                }
                onUpdated={(newPath) => {
                  setSelectedTask({ ...selectedTask, attachment_path: newPath });
                  queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
                }}
              />
            )}
            {selectedTask && <TaskActivityLog taskId={selectedTask.id} />}
          </div>
        </DialogContent>
      </Dialog>

      {/* Editar Tarefa */}
      <Dialog open={!!editingTask} onOpenChange={(open) => !open && setEditingTask(null)}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Editar Tarefa</DialogTitle>
          </DialogHeader>
          {editingTask && (
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Título</Label>
                <Input
                  value={editingTask.title}
                  onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Descrição</Label>
                <Textarea
                  value={editingTask.description || ""}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, description: e.target.value })
                  }
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Responsável</Label>
                  <Select
                    value={editingTask.assignee_id || "none"}
                    onValueChange={(v) => setEditingTask({ ...editingTask, assignee_id: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não atribuído</SelectItem>
                      {profiles.map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tempo (Horas)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editingTask.estimated_hours || ""}
                    onChange={(e) =>
                      setEditingTask({ ...editingTask, estimated_hours: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Prioridade</Label>
                  <Select
                    value={editingTask.priority}
                    onValueChange={(v) => setEditingTask({ ...editingTask, priority: v })}
                  >
                    <SelectTrigger>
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
                </div>
                <div className="space-y-2">
                  <Label>Dificuldade</Label>
                  <Select
                    value={editingTask.difficulty_level || "medium"}
                    onValueChange={(v) =>
                      setEditingTask({ ...editingTask, difficulty_level: v })
                    }
                  >
                    <SelectTrigger>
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
                </div>
              </div>
              <div className="space-y-2">
                <Label>Categoria</Label>
                <Select
                  value={editingTask.task_type || "none"}
                  onValueChange={(v) => setEditingTask({ ...editingTask, task_type: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria</SelectItem>
                    {taskTypes.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setEditingTask(null)}>
                  Cancelar
                </Button>
                <Button onClick={() => updateMutation.mutate(editingTask)}>Salvar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Editar Sprint */}
      <Dialog open={!!editingSprint} onOpenChange={(open) => !open && setEditingSprint(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Editar Sprint</DialogTitle>
          </DialogHeader>
          {editingSprint && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input
                  value={editingSprint.title}
                  onChange={(e) =>
                    setEditingSprint({ ...editingSprint, title: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Objetivo</Label>
                <Textarea
                  value={editingSprint.goal || ""}
                  onChange={(e) =>
                    setEditingSprint({ ...editingSprint, goal: e.target.value })
                  }
                  className="resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início</Label>
                  <Input
                    type="date"
                    value={editingSprint.start_date || ""}
                    onChange={(e) =>
                      setEditingSprint({ ...editingSprint, start_date: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim</Label>
                  <Input
                    type="date"
                    value={editingSprint.end_date || ""}
                    onChange={(e) =>
                      setEditingSprint({ ...editingSprint, end_date: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setEditingSprint(null)}>
                  Cancelar
                </Button>
                <Button onClick={() => updateSprintMutation.mutate(editingSprint)}>
                  Salvar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
