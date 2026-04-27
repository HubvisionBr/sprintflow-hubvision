import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, ArrowLeft, Clock, User, Gauge, MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { KanbanBoard } from "@/components/KanbanBoard";
import { useProfileMap } from "@/hooks/useProfiles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const statusLabels: Record<string, string> = { backlog: "A Fazer", planned: "Planejado", in_progress: "Em Progresso", done: "Concluído" };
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
  { key: "in_progress", label: "Em Progresso", colorClass: "bg-warning" },
];

export default function Roadmap() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const profileMap = useProfileMap();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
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
      const { data } = await supabase.from("projects").select("name").eq("id", projectId).single();
      return data;
    },
    enabled: !!projectId,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints", projectId, "active"],
    queryFn: async () => {
      const { data } = await supabase.from("sprints").select("id, title").eq("project_id", projectId!).neq("status", "completed");
      return data || [];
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

  // BACKLOG: somente tarefas sem sprint
  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items", projectId, "backlog"],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("project_id", projectId!)
        .is("sprint_id", null)
        .order("created_at", { ascending: false });
      return data || [];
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
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      setDialogOpen(false);
      toast.success("Tarefa criada!");
      setNewItem({ title: "", description: "", status: "backlog", priority: "medium", difficulty_level: "medium", estimated_hours: "", sprint_id: "none", assignee_id: "none" });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("roadmap_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap_items"] }),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <h2 className="text-xl font-semibold">Nenhum projeto selecionado</h2>
          <p className="text-muted-foreground mt-2">Escolha um projeto no Dashboard para ver o backlog.</p>
          <Button onClick={() => navigate("/dashboard")} className="mt-4">Voltar ao Dashboard</Button>
        </div>
      </AppLayout>
    );
  }

  const kanbanItems = items.map((item: any) => ({
    id: item.id,
    title: item.title,
    subtitle: item.assignee_id ? profileMap.get(item.assignee_id) : "Sem responsável",
    badge: { label: priorityLabels[item.priority], className: priorityColors[item.priority] },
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
      <div className="flex flex-col h-full gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold truncate">{project?.name || "Projeto"}</h1>
              <p className="text-sm text-muted-foreground">Roadmap (Backlog de tarefas sem Sprint)</p>
            </div>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Nova Tarefa</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
              <DialogHeader><DialogTitle>Nova Tarefa</DialogTitle></DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Título</Label>
                  <Input value={newItem.title} onChange={(e) => setNewItem({ ...newItem, title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} rows={3} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Enviar para Sprint?</Label>
                    <Select value={newItem.sprint_id} onValueChange={(v) => setNewItem({ ...newItem, sprint_id: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Manter no Backlog</SelectItem>
                        {sprints.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Responsável</Label>
                    <Select value={newItem.assignee_id} onValueChange={(v) => setNewItem({ ...newItem, assignee_id: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não atribuído</SelectItem>
                        {profiles.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.email}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Prioridade</Label>
                    <Select value={newItem.priority} onValueChange={(v) => setNewItem({ ...newItem, priority: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(priorityLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Dificuldade</Label>
                    <Select value={newItem.difficulty_level} onValueChange={(v) => setNewItem({ ...newItem, difficulty_level: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(difficultyLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Estimativa (h)</Label>
                    <Input type="number" value={newItem.estimated_hours} onChange={(e) => setNewItem({ ...newItem, estimated_hours: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button onClick={() => createMutation.mutate(newItem)} disabled={!newItem.title}>Salvar</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex-grow min-h-0">
          {isLoading ? (
            <div className="text-muted-foreground">Carregando...</div>
          ) : (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) => items.find((i: any) => i.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => handleStatusChange.mutate({ id, status })}
              currentUserId={user?.id}
            />
          )}
        </div>
      </div>

      <Dialog open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <DialogContent className="sm:max-w-[500px] overflow-hidden">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className={`px-2 py-0.5 text-xs rounded-full ${selectedTask ? priorityColors[selectedTask.priority] : ''}`}>
                {selectedTask ? priorityLabels[selectedTask.priority] : ''}
              </span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-secondary text-secondary-foreground">
                {selectedTask ? statusLabels[selectedTask.status] : ''}
              </span>
            </div>
            <DialogTitle className="text-xl leading-tight break-words pr-6">{selectedTask?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <h4 className="text-sm font-semibold text-muted-foreground mb-1.5">Descrição</h4>
              <p className="text-sm bg-muted/20 p-3 rounded-lg border border-border/50 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">
                {selectedTask?.description || "Nenhuma descrição."}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 text-sm bg-secondary/10 p-3 rounded-lg border border-border/50">
              <div className="flex items-center gap-2 min-w-0">
                <User className="h-4 w-4 shrink-0 text-primary/70" />
                <span className="text-muted-foreground shrink-0">Resp:</span>
                <span className="font-medium truncate" title={selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) : 'Nenhum'}>
                  {selectedTask?.assignee_id ? profileMap.get(selectedTask.assignee_id) : 'Nenhum'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 shrink-0 text-primary/70" />
                <span className="text-muted-foreground shrink-0">Dificuldade:</span>
                <span className="font-medium">{selectedTask?.difficulty_level ? difficultyLabels[selectedTask.difficulty_level] : '—'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-primary/70" />
                <span className="text-muted-foreground shrink-0">Estimativa:</span>
                <span className="font-medium">{selectedTask?.estimated_hours ? `${selectedTask.estimated_hours}h` : '—'}</span>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
