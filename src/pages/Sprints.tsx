import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, ArrowLeft, Calendar, LayoutDashboard, MoreVertical, Pencil, Trash2, CheckCircle } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function Sprints() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [newSprint, setNewSprint] = useState({ title: "", goal: "", start_date: "", end_date: "" });

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data } = await supabase.from("projects").select("name").eq("id", projectId).single();
      return data;
    },
    enabled: !!projectId,
  });

  const { data: sprints = [], isLoading } = useQuery({
    queryKey: ["sprints", projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("sprints")
        .select("*")
        .eq("project_id", projectId!)
        .order("start_date", { ascending: false });
      return data || [];
    },
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof newSprint) => {
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await supabase.from("sprints").insert({
        ...data,
        project_id: projectId,
        user_id: userData.user!.id,
        status: "active",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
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
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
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
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      toast.success("Sprint excluída!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <h2 className="text-xl font-semibold">Nenhum projeto selecionado</h2>
          <Button onClick={() => navigate("/dashboard")} className="mt-4">Voltar ao Dashboard</Button>
        </div>
      </AppLayout>
    );
  }

  const activeSprints = sprints.filter((s: any) => s.status !== "completed");
  const completedSprints = sprints.filter((s: any) => s.status === "completed");

  return (
    <AppLayout>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold truncate">{project?.name || "Projeto"}</h1>
              <p className="text-sm text-muted-foreground">Ciclos de trabalho</p>
            </div>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Nova Sprint</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Criar Sprint</DialogTitle></DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Nome</Label>
                  <Input value={newSprint.title} onChange={(e) => setNewSprint({ ...newSprint, title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Objetivo</Label>
                  <Textarea value={newSprint.goal} onChange={(e) => setNewSprint({ ...newSprint, goal: e.target.value })} className="resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Início</Label>
                    <Input type="date" value={newSprint.start_date} onChange={(e) => setNewSprint({ ...newSprint, start_date: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Fim</Label>
                    <Input type="date" value={newSprint.end_date} onChange={(e) => setNewSprint({ ...newSprint, end_date: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button onClick={() => createMutation.mutate(newSprint)} disabled={!newSprint.title}>Criar</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {!isLoading && (
          <>
            <h3 className="text-xl font-semibold flex items-center gap-2 mt-4">
              Sprints Ativas
              <span className="bg-primary/10 text-primary text-sm px-2 py-0.5 rounded-full">{activeSprints.length}</span>
            </h3>
            {activeSprints.length === 0 ? (
              <div className="text-center py-12 bg-card border border-dashed rounded-xl">
                <p className="text-muted-foreground">Nenhuma sprint em andamento.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {activeSprints.map((sprint: any) => (
                  <Card key={sprint.id} className="flex flex-col hover:shadow-md transition-shadow bg-card border-border/50">
                    <CardHeader className="pb-3">
                      <div className="flex justify-between items-start gap-2">
                        <CardTitle className="text-xl truncate min-w-0" title={sprint.title}>{sprint.title}</CardTitle>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="-mr-2 -mt-2 shrink-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setEditing(sprint)}>
                              <Pencil className="mr-2 h-4 w-4" /> Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => updateMutation.mutate({ id: sprint.id, status: "completed", finished_at: new Date().toISOString() })}>
                              <CheckCircle className="mr-2 h-4 w-4 text-success" /> Concluir Sprint
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => deleteMutation.mutate(sprint.id)}>
                              <Trash2 className="mr-2 h-4 w-4" /> Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2 mt-1 break-words">{sprint.goal || "Sem objetivo."}</p>
                    </CardHeader>
                    <CardContent className="flex-grow">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground bg-secondary p-2 rounded-md w-fit">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span className="whitespace-nowrap">
                          {sprint.start_date ? format(new Date(sprint.start_date), "dd/MM", { locale: ptBR }) : "-"} até {sprint.end_date ? format(new Date(sprint.end_date), "dd/MM", { locale: ptBR }) : "-"}
                        </span>
                      </div>
                    </CardContent>
                    <CardFooter className="border-t pt-4">
                      <Button className="w-full" onClick={() => navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)}>
                        <LayoutDashboard className="mr-2 h-4 w-4" /> Quadro de Tarefas
                      </Button>
                    </CardFooter>
                  </Card>
                ))}
              </div>
            )}

            {completedSprints.length > 0 && (
              <div className="mt-12">
                <div className="mb-4 border-t pt-8">
                  <h3 className="text-lg font-semibold text-muted-foreground flex items-center gap-2">
                    Sprints Concluídas <CheckCircle className="h-4 w-4" />
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-4">
                  {completedSprints.map((sprint: any) => (
                    <Card key={sprint.id} className="bg-muted/30 border-dashed">
                      <CardHeader className="py-4">
                        <CardTitle className="text-base text-muted-foreground opacity-70 truncate" title={sprint.title}>{sprint.title}</CardTitle>
                      </CardHeader>
                      <CardFooter>
                        <Button variant="outline" size="sm" className="w-full text-muted-foreground" onClick={() => navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)}>
                          Ver Histórico
                        </Button>
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Editar Sprint</DialogTitle></DialogHeader>
            {editing && (
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Nome</Label>
                  <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Objetivo</Label>
                  <Textarea value={editing.goal || ""} onChange={(e) => setEditing({ ...editing, goal: e.target.value })} className="resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Início</Label>
                    <Input type="date" value={editing.start_date || ""} onChange={(e) => setEditing({ ...editing, start_date: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Fim</Label>
                    <Input type="date" value={editing.end_date || ""} onChange={(e) => setEditing({ ...editing, end_date: e.target.value })} />
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                  <Button onClick={() => updateMutation.mutate({ id: editing.id, title: editing.title, goal: editing.goal, start_date: editing.start_date, end_date: editing.end_date })}>Salvar</Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
