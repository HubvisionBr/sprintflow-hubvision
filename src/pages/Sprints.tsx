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
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  ArrowLeft,
  Calendar,
  LayoutDashboard,
  MoreVertical,
  Pencil,
  Trash2,
  CheckCircle,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Sprint = {
  id: string;
  title: string;
  goal: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  project_id: string | null;
  user_id: string;
};

export default function Sprints() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Sprint | null>(null);
  const [newSprint, setNewSprint] = useState({ title: "", goal: "", start_date: "", end_date: "" });

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data, error } = await supabase.from("projects").select("name").eq("id", projectId).single();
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
      return data as Sprint[];
    },
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof newSprint) => {
      const payload = {
        title: data.title,
        goal: data.goal || null,
        start_date: data.start_date || null,
        end_date: data.end_date || null,
        project_id: projectId,
        user_id: user!.id,
        status: "active",
      };
      const { error } = await supabase.from("sprints").insert(payload as any);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints", projectId] });
      setDialogOpen(false);
      setNewSprint({ title: "", goal: "", start_date: "", end_date: "" });
      toast.success("Sprint criada!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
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
      toast.success("Sprint excluída!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <h2 className="text-xl font-semibold mb-2">Nenhum projeto selecionado</h2>
          <p className="text-muted-foreground mb-4">Selecione um projeto no Dashboard para ver suas sprints.</p>
          <Button onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Voltar ao Dashboard
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="font-display text-3xl font-bold">
                {project ? project.name : <Skeleton className="h-8 w-48" />}
              </h1>
              <p className="text-muted-foreground mt-1">Gerencie os ciclos de trabalho (Sprints)</p>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" /> Nova Sprint
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Criar Sprint</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Nome</Label>
                  <Input
                    value={newSprint.title}
                    onChange={(e) => setNewSprint({ ...newSprint, title: e.target.value })}
                    placeholder="Sprint 1"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Objetivo</Label>
                  <Textarea
                    value={newSprint.goal}
                    onChange={(e) => setNewSprint({ ...newSprint, goal: e.target.value })}
                    className="resize-none"
                    rows={3}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Início</Label>
                    <Input
                      type="date"
                      value={newSprint.start_date}
                      onChange={(e) => setNewSprint({ ...newSprint, start_date: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Fim</Label>
                    <Input
                      type="date"
                      value={newSprint.end_date}
                      onChange={(e) => setNewSprint({ ...newSprint, end_date: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button onClick={() => createMutation.mutate(newSprint)} disabled={!newSprint.title}>
                  Criar
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-48 w-full rounded-xl" />
            ))}
          </div>
        ) : sprints.length === 0 ? (
          <div className="text-center py-20 bg-muted/20 border border-dashed rounded-xl">
            <p className="text-muted-foreground mb-4">Nenhuma sprint criada neste projeto.</p>
            <Button onClick={() => setDialogOpen(true)}>Planejar Sprint</Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {sprints.map((sprint) => (
              <Card
                key={sprint.id}
                className={`flex flex-col hover:shadow-md transition-shadow bg-card ${
                  sprint.status === "completed" ? "opacity-70" : ""
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex justify-between items-start gap-2">
                    <CardTitle className="text-xl line-clamp-2 break-words min-w-0 flex-1">{sprint.title}</CardTitle>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="-mr-2 -mt-2">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(sprint)}>
                          <Pencil className="mr-2 h-4 w-4" /> Editar
                        </DropdownMenuItem>
                        {sprint.status !== "completed" && (
                          <DropdownMenuItem
                            onSelect={() =>
                              updateMutation.mutate({
                                id: sprint.id,
                                status: "completed",
                                finished_at: new Date().toISOString(),
                              })
                            }
                          >
                            <CheckCircle className="mr-2 h-4 w-4" /> Concluir Sprint
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => deleteMutation.mutate(sprint.id)}
                        >
                          <Trash2 className="mr-2 h-4 w-4" /> Excluir
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2 mt-1 break-words">
                    {sprint.goal || "Sem objetivo."}
                  </p>
                </CardHeader>
                <CardContent className="flex-grow">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground bg-secondary/50 px-2 py-1.5 rounded-md w-fit max-w-full">
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {sprint.start_date ? format(new Date(sprint.start_date), "dd/MM", { locale: ptBR }) : "-"} até{" "}
                      {sprint.end_date ? format(new Date(sprint.end_date), "dd/MM", { locale: ptBR }) : "-"}
                    </span>
                    {sprint.status === "completed" && (
                      <span className="font-medium">(Concluída)</span>
                    )}
                  </div>
                </CardContent>
                <CardFooter className="border-t pt-4">
                  <Button
                    className="w-full"
                    variant={sprint.status === "completed" ? "outline" : "default"}
                    onClick={() => navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)}
                  >
                    <LayoutDashboard className="mr-2 h-4 w-4" />{" "}
                    {sprint.status === "completed" ? "Ver Relatório/Quadro" : "Quadro de Tarefas"}
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar Sprint</DialogTitle>
            </DialogHeader>
            {editing && (
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Nome</Label>
                  <Input
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Objetivo</Label>
                  <Textarea
                    value={editing.goal || ""}
                    onChange={(e) => setEditing({ ...editing, goal: e.target.value })}
                    className="resize-none"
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
                  >
                    Salvar
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
