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
import { Plus, ArrowLeft, LayoutTemplate } from "lucide-react";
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

const kanbanColumns = [
  { key: "backlog", label: "Backlog", colorClass: "bg-muted-foreground" },
  { key: "planned", label: "Planejado", colorClass: "bg-primary" },
  { key: "in_progress", label: "Em progresso", colorClass: "bg-warning" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

export default function Roadmap() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const profileMap = useProfileMap();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newItem, setNewItem] = useState({ title: "", description: "", status: "backlog", priority: "medium" });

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

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof newItem) => {
      const { error } = await supabase.from("roadmap_items").insert({
        ...data,
        project_id: projectId,
        user_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] });
      setDialogOpen(false);
      setNewItem({ title: "", description: "", status: "backlog", priority: "medium" });
      toast.success("Tarefa criada!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("roadmap_items").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] }),
    onError: (e: any) => toast.error(e.message),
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
    subtitle: profileMap.get(item.user_id) ?? "—",
    badge: { label: priorityLabels[item.priority], className: priorityColors[item.priority] },
    userId: item.user_id,
  }));

  return (
    <AppLayout>
      <div className="animate-fade-in flex flex-col gap-6 h-full">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/dashboard")}
              className="text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h2 className="font-display text-2xl font-bold leading-tight">
                {project ? project.name : <Skeleton className="h-7 w-48" />}
              </h2>
              <p className="text-sm text-muted-foreground">Roadmap (Backlog) do projeto</p>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nova Tarefa
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="font-display">Nova Tarefa</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Título</Label>
                  <Input
                    value={newItem.title}
                    onChange={(e) => setNewItem({ ...newItem, title: e.target.value })}
                    placeholder="Ex: Criar tela de login"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea
                    value={newItem.description}
                    onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                    className="resize-none"
                    rows={3}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Status inicial</Label>
                    <Select value={newItem.status} onValueChange={(v) => setNewItem({ ...newItem, status: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(statusLabels).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Prioridade</Label>
                    <Select value={newItem.priority} onValueChange={(v) => setNewItem({ ...newItem, priority: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(priorityLabels).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button
                  onClick={() => createMutation.mutate(newItem)}
                  disabled={!newItem.title || createMutation.isPending}
                >
                  {createMutation.isPending ? "Salvando..." : "Salvar"}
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
    </AppLayout>
  );
}
