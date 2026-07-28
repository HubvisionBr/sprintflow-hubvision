import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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
  Gauge,
  Pencil,
  MoreVertical,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useProfileMap } from "@/hooks/useProfiles";
import {
  priorityLabels,
  priorityColors,
  statusLabels,
  statusOrder,
  statusBadgeColors,
  difficultyLabels,
  taskTypes,
  taskTypeColors,
  TypeBadge,
} from "@/lib/task-constants";
import { TaskActivityLog } from "./TaskActivityLog";
import { TaskComments } from "./TaskComments";
import { TaskAttachments } from "./TaskAttachments";
import { notifyError } from "@/lib/errors";

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  difficulty_level: string | null;
  task_type: string | null;
  assignee_id: string | null;
  estimated_hours: number | null;
  user_id: string;
}

export function TaskDetailModal({
  task,
  open,
  onOpenChange,
  profiles,
  canEdit,
  canComplete,
  onUpdated,
  onDeleted,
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
  queryKey: any[];
}) {
  const qc = useQueryClient();
  const profileMap = useProfileMap();

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");
  const [editingHours, setEditingHours] = useState(false);
  const [hoursDraft, setHoursDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (task) {
      setTitleDraft(task.title);
      setDescDraft(task.description ?? "");
      setHoursDraft(task.estimated_hours != null ? String(task.estimated_hours) : "");
      setEditingTitle(false);
      setEditingDesc(false);
      setEditingHours(false);
    }
  }, [task?.id]);

  const patchMutation = useMutation({
    mutationFn: async (patch: Record<string, any>) => {
      const { error } = await (supabase.from("roadmap_items") as any).update(patch).eq("id", task!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      onUpdated?.();
      toast.success("Salvo", { duration: 1500 });
    },
    onError: (err) => notifyError(err),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", task!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast.success("Tarefa excluída");
      onDeleted?.();
      onOpenChange(false);
    },
    onError: (err) => notifyError(err),
  });

  if (!task) return null;

  const handleStatusChange = (v: string) => {
    if (v === "done" && !canComplete) {
      toast.error("Apenas o criador da tarefa, do projeto ou da sprint pode concluí-la.");
      return;
    }
    patchMutation.mutate({ status: v });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[620px] max-h-[90vh] p-0 flex flex-col gap-0">
          <DialogHeader className="p-5 pb-3 border-b space-y-3">
            {/* Badges row = inline editable */}
            <div className="flex items-center flex-wrap gap-2 pr-8">
              {/* Priority */}
              <Select
                value={task.priority}
                onValueChange={(v) => patchMutation.mutate({ priority: v })}
                disabled={!canEdit}
              >
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium",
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

              {/* Status */}
              <Select value={task.status} onValueChange={handleStatusChange} disabled={!canEdit}>
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium",
                    statusBadgeColors[task.status]
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOrder.map((k) => (
                    <SelectItem key={k} value={k} disabled={k === "done" && !canComplete}>
                      {statusLabels[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Type */}
              <Select
                value={task.task_type ?? "none"}
                onValueChange={(v) =>
                  patchMutation.mutate({ task_type: v === "none" ? null : v })
                }
                disabled={!canEdit}
              >
                <SelectTrigger
                  className={cn(
                    "h-7 w-auto gap-1.5 rounded border-0 px-2 text-[10px] font-bold uppercase tracking-wide",
                    task.task_type
                      ? taskTypeColors[task.task_type]
                      : "bg-muted text-muted-foreground border border-dashed"
                  )}
                >
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem tipo</SelectItem>
                  {taskTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="ml-auto">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label="Mais ações"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Ações</DropdownMenuLabel>
                    <DropdownMenuSeparator />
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

            {/* Title inline editable */}
            {editingTitle ? (
              <div className="flex items-center gap-2">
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
                  className="text-lg font-semibold"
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
                  "text-xl leading-tight break-words group flex items-start gap-2",
                  canEdit && "cursor-text hover:text-primary transition-colors"
                )}
                onClick={() => canEdit && setEditingTitle(true)}
              >
                <span className="flex-1">{task.title}</span>
                {canEdit && (
                  <Pencil className="h-4 w-4 opacity-0 group-hover:opacity-50 transition-opacity shrink-0 mt-1" />
                )}
              </DialogTitle>
            )}
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <h4 className="text-sm font-semibold text-muted-foreground">Descrição</h4>
                {canEdit && !editingDesc && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setEditingDesc(true)}
                  >
                    <Pencil className="h-3 w-3 mr-1" /> Editar
                  </Button>
                )}
              </div>
              {editingDesc ? (
                <div className="space-y-2">
                  <Textarea
                    autoFocus
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    rows={5}
                    placeholder="Adicione detalhes, critérios de aceite..."
                    className="min-h-[120px]"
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
                      onClick={() => {
                        patchMutation.mutate({ description: descDraft });
                        setEditingDesc(false);
                      }}
                    >
                      Salvar
                    </Button>
                  </div>
                </div>
              ) : (
                <p
                  className={cn(
                    "text-sm bg-muted/20 p-3 rounded-lg border border-border/50 whitespace-pre-wrap break-words min-h-[60px]",
                    !task.description && "text-muted-foreground italic"
                  )}
                >
                  {task.description || "Nenhuma descrição."}
                </p>
              )}
            </div>

            {/* Meta grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Assignee */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                  <User className="h-3 w-3" /> Responsável
                </label>
                <Select
                  value={task.assignee_id ?? "none"}
                  onValueChange={(v) =>
                    patchMutation.mutate({ assignee_id: v === "none" ? null : v })
                  }
                  disabled={!canEdit}
                >
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder="Não atribuído" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não atribuído</SelectItem>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Difficulty */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                  <Gauge className="h-3 w-3" /> Dificuldade
                </label>
                <Select
                  value={task.difficulty_level ?? "medium"}
                  onValueChange={(v) => patchMutation.mutate({ difficulty_level: v })}
                  disabled={!canEdit}
                >
                  <SelectTrigger className="h-9 text-sm">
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

              {/* Hours */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Tempo (h)
                </label>
                {editingHours ? (
                  <div className="flex gap-1">
                    <Input
                      autoFocus
                      type="number"
                      min="0"
                      step="0.5"
                      value={hoursDraft}
                      onChange={(e) => setHoursDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          patchMutation.mutate({
                            estimated_hours: hoursDraft ? parseFloat(hoursDraft) : null,
                          });
                          setEditingHours(false);
                        } else if (e.key === "Escape") {
                          setEditingHours(false);
                        }
                      }}
                      onBlur={() => {
                        patchMutation.mutate({
                          estimated_hours: hoursDraft ? parseFloat(hoursDraft) : null,
                        });
                        setEditingHours(false);
                      }}
                      className="h-9 text-sm"
                    />
                  </div>
                ) : (
                  <button
                    disabled={!canEdit}
                    onClick={() => setEditingHours(true)}
                    className={cn(
                      "h-9 w-full flex items-center justify-between rounded-md border border-input bg-background px-3 text-sm text-left transition-colors",
                      canEdit && "hover:border-primary/50 hover:bg-muted/30 cursor-text",
                      !task.estimated_hours && "text-muted-foreground italic"
                    )}
                  >
                    {task.estimated_hours != null ? `${task.estimated_hours}h` : "Não definido"}
                    {canEdit && <Pencil className="h-3 w-3 opacity-40" />}
                  </button>
                )}
              </div>
            </div>

            <TaskAttachments taskId={task.id} canEdit={canEdit} />
            <TaskActivityLog taskId={task.id} />
            <TaskComments taskId={task.id} />
          </div>
        </DialogContent>
      </Dialog>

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
