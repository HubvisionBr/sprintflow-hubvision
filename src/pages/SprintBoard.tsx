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
import { Plus, ArrowLeft, Clock, User, Gauge, MoreVertical, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { useProfileMap } from "@/hooks/useProfiles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type RoadmapItem = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  user_id: string;
  assignee_id: string | null;
  difficulty_level: string | null;
  estimated_hours: number | null;
  sprint_id: string | null;
  project_id: string | null;
};

type SprintRow = {
  id: string;
  title: string;
  goal: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
};

const statusLabels: Record<string, string> = {
  backlog: "A Fazer",
  in_progress: "Em Progresso",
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
  high: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  critical: "bg-destructive/10 text-destructive",
};
const difficultyLabels: Record<string, string> = {
  easy: "Fácil",
  medium: "Médio",
  hard: "Difícil",
};

const kanbanColumns = [
  { key: "backlog", label: "A Fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Em Progresso", colorClass: "bg-orange-500" },
  { key: "done", label: "Concluído", colorClass: "bg-green-500" },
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
  const [selectedTask, setSelectedTask] = useState<RoadmapItem | null>(null);
  const [editingSprint, setEditingSprint] = useState<SprintRow | null>(null);
  const [newItem, setNewItem] = useState({
    title: "",
    description: "",
    status: "backlog",
    priority: "medium",
    difficulty_level: "medium",
    estimated_hours: "",
    assignee_id: "none",
  });

  const { data: sprint } = useQuery({
    queryKey: ["sprint", sprintId],
    queryFn: async () => {
      if (!sprintId) return null;
      const { data, error } = await supabase
        .from("sprints")
        .select("id, title, goal, start_date, end_date, status")
        .eq("id", sprintId)
        .single();
      if (error) throw error;
      return data as SprintRow;
    },
    enabled: !!sprintId,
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
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("sprint_id", sprintId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as RoadmapItem[];
    },
    enabled: !!sprintId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof newItem) => {
      const payload = {
        title: data.title,
        description: data.description || null,
        status: data.status,
        priority: data.priority,
        difficulty_level: data.difficulty_level,
        project_id: projectId,
        sprint_id: sprintId,
        user_id: user!.id,
        assignee_id: data.assignee_id === "none" ? null : data.assignee_id,
        estimated_hours: data.estimated_hours ? parseFloat(data.estimated_hours) : null,
      };
      const { error } = await supabase.from("roadmap_items").insert(payload as any);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      setDialogOpen(false);
      setNewItem({
        title: "",
        description: "",
        status: "backlog",
        priority: "medium",
        difficulty_level: "medium",
        estimated_hours: "",
        assignee_id: "none",
      });
      toast.success("Tarefa adicionada à Sprint!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("roadmap_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] }),
  });

  const updateSprintMutation = useMutation({
    mutationFn: async (data: SprintRow) => {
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
    onError: (e: any) => toast.error(e.message),
  });

  if (!sprintId || !projectId) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <h2 className="text-xl font-semibold mb-2">Contexto inválido</h2>
          <p className="text-muted-foreground mb-4">Selecione uma sprint para abrir o quadro.</p>
          <Button onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Voltar ao Dashboard
          </Button>
        </div>
      </AppLayout>
    );
  }

  const kanbanItems: KanbanItem[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: item.assignee_id ? profileMap.get(item.assignee_id) : "Sem responsável",
    badge: {
      label: priorityLabels[item.priority] ?? item.priority,
      className: priorityColors[item.priority],
    },
    userId: item.user_id,
    onClick: () => setSelectedTask(item),
    actions: (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-md hover:bg-muted"
            onClick={(e) => e.stopPropagation()}
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuLabel>Mover para</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {kanbanColumns
            .filter((c) => c.key !== item.status)
            .map((c) => (
              <DropdownMenuItem
                key={c.key}
                onClick={() => handleStatusChange.mutate({ id: item.id, status: c.key })}
              >
                {c.label}
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  }));

  return (
    <AppLayout>
      <div className="flex flex-col h-full space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(`/sprints?project=${projectId}`)}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-3xl font-bold">
                  {sprint ? sprint.title : <Skeleton className="h-8 w-48" />}
                </h1>
                {sprint && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={() => setEditingSprint(sprint)}
                    title="Editar sprint"
                  >
                    <Settings2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground mt-1">Quadro de Processo</p>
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
              <div className="space-y-4 py-4">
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
                        {profiles.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Tempo Estimado (Horas)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={newItem.estimated_hours}
                      onChange={(e) => setNewItem({ ...newItem, estimated_hours: e.target.value })}
                      placeholder="Ex: 4.5"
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
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-96 w-full rounded-xl" />
              ))}
            </div>
          ) : items.length > 0 ? (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) => items.find((i) => i.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => handleStatusChange.mutate({ id, status })}
              currentUserId={user?.id}
            />
          ) : (
            <div className="flex h-full min-h-[40vh] items-center justify-center border-dashed border-2 rounded-xl">
              <p className="text-muted-foreground">O quadro da sprint está limpo.</p>
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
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
            </div>
            <DialogTitle className="text-2xl break-words leading-tight">{selectedTask?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-6 py-4">
            <div>
              <h4 className="text-sm font-semibold text-muted-foreground mb-2">Descrição</h4>
              <p className="text-sm bg-muted/30 p-3 rounded-lg border whitespace-pre-wrap break-words">
                {selectedTask?.description || "Nenhuma descrição detalhada."}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <User className="h-3.5 w-3.5" /> Responsável
                </span>
                <span className="font-medium truncate" title={selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) : "Nenhum"}>
                  {selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) : "Nenhum"}
                </span>
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <Gauge className="h-3.5 w-3.5" /> Dificuldade
                </span>
                <span className="font-medium">
                  {selectedTask?.difficulty_level
                    ? difficultyLabels[selectedTask.difficulty_level]
                    : "—"}
                </span>
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <Clock className="h-3.5 w-3.5" /> Estimativa
                </span>
                <span className="font-medium">
                  {selectedTask?.estimated_hours ? `${selectedTask.estimated_hours}h` : "—"}
                </span>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Sprint settings modal */}
      <Dialog
        open={!!editingSprint}
        onOpenChange={(open) => !open && setEditingSprint(null)}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Editar Sprint Atual</DialogTitle>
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
                  value={editingSprint.goal ?? ""}
                  onChange={(e) =>
                    setEditingSprint({ ...editingSprint, goal: e.target.value })
                  }
                  className="resize-none"
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início</Label>
                  <Input
                    type="date"
                    value={editingSprint.start_date ?? ""}
                    onChange={(e) =>
                      setEditingSprint({ ...editingSprint, start_date: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim</Label>
                  <Input
                    type="date"
                    value={editingSprint.end_date ?? ""}
                    onChange={(e) =>
                      setEditingSprint({ ...editingSprint, end_date: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setEditingSprint(null)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() => updateSprintMutation.mutate(editingSprint)}
                  disabled={!editingSprint.title || updateSprintMutation.isPending}
                >
                  {updateSprintMutation.isPending ? "Salvando..." : "Salvar"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
