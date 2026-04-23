import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, ArrowLeft, Zap, Link2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import type { Database } from "@/integrations/supabase/types";

type Sprint = Database["public"]["Tables"]["sprints"]["Row"];
type SprintInsert = Database["public"]["Tables"]["sprints"]["Insert"];

const kanbanColumns = [
  { key: "planning", label: "Planejamento", colorClass: "bg-muted-foreground" },
  { key: "active", label: "Ativo", colorClass: "bg-primary" },
  { key: "completed", label: "Concluído", colorClass: "bg-success" },
];

function LinkItemsDialog({ sprint, projectId }: { sprint: Sprint; projectId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const { data: roadmapItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ["roadmap_items", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("project_id", projectId)
        .order("title");
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const { data: linkedIds = [], isLoading: loadingLinks } = useQuery({
    queryKey: ["sprint_items", sprint.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sprint_items")
        .select("roadmap_item_id")
        .eq("sprint_id", sprint.id);
      if (error) throw error;
      return data.map((d) => d.roadmap_item_id);
    },
    enabled: open,
  });

  const toggleItem = useMutation({
    mutationFn: async (roadmapItemId: string) => {
      setProcessingId(roadmapItemId);
      const isLinked = linkedIds.includes(roadmapItemId);
      if (isLinked) {
        const { error } = await supabase
          .from("sprint_items")
          .delete()
          .eq("sprint_id", sprint.id)
          .eq("roadmap_item_id", roadmapItemId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("sprint_items")
          .insert({ sprint_id: sprint.id, roadmap_item_id: roadmapItemId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprint_items", sprint.id] });
      setProcessingId(null);
    },
    onError: (e: any) => {
      toast.error(e.message);
      setProcessingId(null);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <Link2 className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Tarefas da Sprint</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Selecione as tarefas do Backlog que farão parte de:{" "}
            <span className="font-medium text-foreground">{sprint.title}</span>
          </p>
        </DialogHeader>
        {loadingItems || loadingLinks ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : roadmapItems.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">O Backlog deste projeto está vazio.</p>
          </div>
        ) : (
          <div className="max-h-80 space-y-2 overflow-auto">
            {roadmapItems.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-secondary"
              >
                <Checkbox
                  checked={linkedIds.includes(item.id)}
                  onCheckedChange={() => toggleItem.mutate(item.id)}
                  disabled={processingId === item.id}
                />
                <div className="flex-1">
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.status.replace("_", " ")} • {item.priority}
                  </p>
                </div>
              </label>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Sprints() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Sprint | null>(null);
  const [newSprint, setNewSprint] = useState<Partial<SprintInsert>>({
    title: "",
    goal: "",
    status: "planning",
    start_date: "",
    end_date: "",
  });

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data, error } = await supabase
        .from("projects")
        .select("name")
        .eq("id", projectId)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const { data: sprints = [], isLoading } = useQuery({
    queryKey: ["sprints", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sprints")
        .select("*")
        .eq("project_id", projectId)
        .order("start_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: Partial<SprintInsert>) => {
      const { error } = await supabase
        .from("sprints")
        .insert({ ...data, project_id: projectId, user_id: user!.id } as SprintInsert);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints", projectId] });
      setDialogOpen(false);
      setNewSprint({ title: "", goal: "", status: "planning", start_date: "", end_date: "" });
      toast.success("Sprint criada com sucesso!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: Partial<Sprint> & { id: string }) => {
      const { error } = await supabase.from("sprints").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints", projectId] });
      setEditing(null);
      toast.success("Sprint atualizada!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("sprints").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Sprint removida!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="animate-fade-in flex flex-col items-center justify-center py-24 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <Zap className="h-8 w-8 text-primary" />
          </div>
          <h3 className="mb-2 font-display text-xl font-semibold text-foreground">
            Nenhum projeto selecionado
          </h3>
          <p className="mb-6 max-w-sm text-sm text-muted-foreground">
            Para gerenciar os ciclos de trabalho (Sprints), você precisa entrar em um projeto específico.
          </p>
          <Button onClick={() => navigate("/dashboard")} size="lg" className="shadow-sm">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar para Projetos
          </Button>
        </div>
      </AppLayout>
    );
  }

  const kanbanItems: KanbanItem[] = sprints.map((sprint) => {
    const subtitleText =
      sprint.start_date && sprint.end_date
        ? `${format(new Date(sprint.start_date), "dd/MM", { locale: ptBR })} — ${format(
            new Date(sprint.end_date),
            "dd/MM",
            { locale: ptBR }
          )}`
        : "Datas não definidas";

    return {
      id: sprint.id,
      title: sprint.title,
      subtitle: sprint.goal ? `${sprint.goal} • ${subtitleText}` : subtitleText,
      userId: sprint.user_id,
      actions:
        sprint.user_id === user?.id ? (
          <div className="flex items-center gap-0.5">
            <LinkItemsDialog sprint={sprint} projectId={projectId} />
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setEditing(sprint)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => deleteMutation.mutate(sprint.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        ) : undefined,
    };
  });

  return (
    <AppLayout>
      <div className="animate-fade-in flex h-full flex-col space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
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
                {project ? project.name : <Skeleton className="h-7 w-40" />}
              </h2>
              <p className="text-sm text-muted-foreground">Sprints (Ciclos de trabalho) do projeto</p>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nova Sprint
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <DialogHeader>
                <DialogTitle className="text-xl font-semibold">Nova Sprint</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Nome da Sprint</Label>
                  <Input
                    value={newSprint.title || ""}
                    onChange={(e) => setNewSprint({ ...newSprint, title: e.target.value })}
                    placeholder="Ex: Sprint 1 - MVP"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Objetivo principal</Label>
                  <Textarea
                    value={newSprint.goal || ""}
                    onChange={(e) => setNewSprint({ ...newSprint, goal: e.target.value })}
                    className="h-20 resize-none"
                    placeholder="Qual o foco desta sprint?"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Início</Label>
                    <Input
                      type="date"
                      value={newSprint.start_date || ""}
                      onChange={(e) => setNewSprint({ ...newSprint, start_date: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Fim</Label>
                    <Input
                      type="date"
                      value={newSprint.end_date || ""}
                      onChange={(e) => setNewSprint({ ...newSprint, end_date: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() => createMutation.mutate(newSprint)}
                  disabled={
                    !newSprint.title ||
                    !newSprint.start_date ||
                    !newSprint.end_date ||
                    createMutation.isPending
                  }
                >
                  {createMutation.isPending ? "Criando..." : "Criar"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="min-h-0 flex-grow">
          {isLoading ? (
            <div className="flex h-full gap-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex-1 space-y-4 rounded-xl border border-border/50 bg-muted/20 p-4"
                >
                  <Skeleton className="h-6 w-1/3" />
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ))}
            </div>
          ) : sprints.length === 0 ? (
            <Card className="flex h-full items-center justify-center border-dashed border-border/50 bg-card/50 shadow-sm">
              <div className="text-center">
                <p className="mb-4 text-muted-foreground">
                  Nenhuma sprint planejada para este projeto.
                </p>
                <Button variant="outline" onClick={() => setDialogOpen(true)}>
                  Planejar primeira sprint
                </Button>
              </div>
            </Card>
          ) : (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) => sprints.find((s) => s.id === item.id)?.status ?? "planning"}
              onStatusChange={(id, status) => updateMutation.mutate({ id, status })}
              currentUserId={user?.id}
            />
          )}
        </div>
      </div>

      {/* Modal de Edição */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="rounded-xl border-border/50 shadow-xl sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold">Editar Sprint</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Nome da Sprint</Label>
                <Input
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Objetivo principal</Label>
                <Textarea
                  value={editing.goal || ""}
                  onChange={(e) => setEditing({ ...editing, goal: e.target.value })}
                  className="h-20 resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início</Label>
                  <Input
                    type="date"
                    value={editing.start_date || ""}
                    onChange={(e) => setEditing({ ...editing, start_date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim</Label>
                  <Input
                    type="date"
                    value={editing.end_date || ""}
                    onChange={(e) => setEditing({ ...editing, end_date: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setEditing(null)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() =>
                    updateMutation.mutate({
                      id: editing.id,
                      title: editing.title,
                      goal: editing.goal,
                      start_date: editing.start_date,
                      end_date: editing.end_date,
                    })
                  }
                  disabled={!editing.title || updateMutation.isPending}
                >
                  Salvar Alterações
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
