import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, ArrowLeft, LayoutTemplate, Clock, User, Gauge } from "lucide-react";
import { toast } from "sonner";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { useProfileMap } from "@/hooks/useProfiles";

const statusLabels: Record<string, string> = { backlog: "Backlog", planned: "Planejado", in_progress: "Em progresso", done: "Concluído" };
const priorityLabels: Record<string, string> = { low: "Baixa", medium: "Média", high: "Alta", critical: "Crítica" };
const priorityColors: Record<string, string> = {
  low: "bg-secondary text-secondary-foreground",
  medium: "bg-primary/10 text-primary",
  high: "bg-warning/10 text-warning",
  critical: "bg-destructive/10 text-destructive",
};
const difficultyLabels: Record<string, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };

const kanbanColumns = [
  { key: "backlog", label: "Backlog", colorClass: "bg-muted-foreground" },
  { key: "planned", label: "Planejado", colorClass: "bg-primary" },
  { key: "in_progress", label: "Em progresso", colorClass: "bg-warning" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

interface RoadmapItem {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  user_id: string;
  project_id: string | null;
  sprint_id: string | null;
  assignee_id: string | null;
  estimated_hours: number | null;
  difficulty_level: string | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string;
}

export default function Roadmap() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const profileMap = useProfileMap();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<RoadmapItem | null>(null);
  const [newItem, setNewItem] = useState({
    title: "",
    description: "",
    status: "backlog",
    priority: "medium",
    difficulty_level: "medium",
    estimated_hours: "",
    sprint_id: "none",
    assignee_id: "none",
  });

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data, error } = await supabase.from("projects").select("name").eq("id", projectId).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints-list", projectId],
    queryFn: async () => {
      const { data } = await supabase.from("sprints").select("id, title").eq("project_id", projectId!);
      return data || [];
    },
    enabled: !!projectId,
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-list"],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, email");
      return data || [];
    },
  });

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as RoadmapItem[];
    },
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof newItem) => {
      const payload = {
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        difficulty_level: data.difficulty_level,
        project_id: projectId,
        user_id: user!.id,
        sprint_id: data.sprint_id === "none" ? null : data.sprint_id,
        assignee_id: data.assignee_id === "none" ? null : data.assignee_id,
        estimated_hours: data.estimated_hours ? parseFloat(data.estimated_hours) : null,
      };
      const { error } = await supabase.from("roadmap_items").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] });
      setDialogOpen(false);
      setNewItem({ title: "", description: "", status: "backlog", priority: "medium", difficulty_level: "medium", estimated_hours: "", sprint_id: "none", assignee_id: "none" });
      toast.success("Tarefa criada com sucesso!");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("roadmap_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="animate-fade-in flex flex-col items-center justify-center py-24 text-center bg-card rounded-2xl border border-dashed border-border shadow-sm">
          <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <LayoutTemplate className="h-8 w-8 text-primary" />
          </div>
          <h3 className="font-display text-xl font-semibold mb-2 text-foreground">Nenhum projeto selecionado</h3>
          <p className="text-muted-foreground max-w-sm mb-6 text-sm">
            Para visualizar o Roadmap ou gerenciar tarefas, você precisa entrar em um projeto específico.
          </p>
          <Button onClick={() => navigate("/dashboard")} size="lg" className="shadow-sm">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar para Meus Projetos
          </Button>
        </div>
      </AppLayout>
    );
  }

  const kanbanItems: KanbanItem[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: item.assignee_id ? profileMap.get(item.assignee_id) ?? "—" : "Sem responsável",
    badge: { label: priorityLabels[item.priority], className: priorityColors[item.priority] },
    userId: item.user_id,
    onClick: () => setSelectedTask(item),
  }));

  return (
    <AppLayout>
      <div className="animate-fade-in flex flex-col gap-6 h-full">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} className="text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h2 className="font-display text-2xl font-bold leading-tight">
                {project ? project.name : <Skeleton className="h-7 w-48" />}
              </h2>
              <p className="text-sm text-muted-foreground">Roadmap (Backlog de Tarefas)</p>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nova Tarefa
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="font-display">Nova Tarefa</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Título da Tarefa</Label>
                  <Input value={newItem.title} onChange={(e) => setNewItem({ ...newItem, title: e.target.value })} placeholder="Ex: Criar tela de login" />
                </div>
                <div className="space-y-2">
                  <Label>Descrição Detalhada</Label>
                  <Textarea value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} rows={4} className="resize-none" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Vincular à Sprint</Label>
                    <Select value={newItem.sprint_id} onValueChange={(v) => setNewItem({ ...newItem, sprint_id: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Backlog (Sem Sprint)</SelectItem>
                        {sprints.map((s) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Responsável</Label>
                    <Select value={newItem.assignee_id} onValueChange={(v) => setNewItem({ ...newItem, assignee_id: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não atribuído</SelectItem>
                        {profiles.map((p) => <SelectItem key={p.id} value={p.id}>{p.email}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Prioridade</Label>
                    <Select value={newItem.priority} onValueChange={(v) => setNewItem({ ...newItem, priority: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(priorityLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Dificuldade</Label>
                    <Select value={newItem.difficulty_level} onValueChange={(v) => setNewItem({ ...newItem, difficulty_level: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(difficultyLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Estimativa (h)</Label>
                    <Input type="number" min="0" step="0.5" value={newItem.estimated_hours} onChange={(e) => setNewItem({ ...newItem, estimated_hours: e.target.value })} placeholder="Ex: 4.5" />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button onClick={() => createMutation.mutate(newItem)} disabled={!newItem.title || createMutation.isPending}>
                  {createMutation.isPending ? "Salvando..." : "Criar Tarefa"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex-grow min-h-0">
          {isLoading ? (
            <div className="flex gap-4 h-full">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex-1 space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card className="h-full border-dashed border-border/50 shadow-sm flex items-center justify-center bg-card/50 py-24">
              <div className="text-center">
                <p className="text-muted-foreground mb-4">O backlog deste projeto está vazio.</p>
                <Button variant="outline" onClick={() => setDialogOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Adicionar primeira tarefa
                </Button>
              </div>
            </Card>
          ) : (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) => items.find((i) => i.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => handleStatusChange.mutate({ id, status })}
              currentUserId={user?.id}
            />
          )}
        </div>
      </div>

      {/* Modal de Detalhes da Tarefa */}
      <Dialog open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
          <DialogHeader className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedTask && (
                <>
                  <span className={`px-2 py-0.5 text-xs rounded-full ${priorityColors[selectedTask.priority]}`}>
                    {priorityLabels[selectedTask.priority]}
                  </span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-secondary text-secondary-foreground">
                    {statusLabels[selectedTask.status]}
                  </span>
                </>
              )}
            </div>
            <DialogTitle className="text-2xl font-display break-words leading-tight">{selectedTask?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-6 py-2">
            <div>
              <h4 className="text-sm font-semibold text-muted-foreground mb-2">Descrição</h4>
              <p className="text-sm bg-muted/30 p-3 rounded-lg border whitespace-pre-wrap break-words">
                {selectedTask?.description || "Nenhuma descrição detalhada fornecida."}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <User className="h-3.5 w-3.5" /> Responsável
                </span>
                <span className="font-medium truncate" title={selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) ?? "—" : "Não atribuído"}>
                  {selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) ?? "—" : "Não atribuído"}
                </span>
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <Gauge className="h-3.5 w-3.5" /> Dificuldade
                </span>
                <span className="font-medium">
                  {selectedTask?.difficulty_level ? difficultyLabels[selectedTask.difficulty_level] : "—"}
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
    </AppLayout>
  );
}
