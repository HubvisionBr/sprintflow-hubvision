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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Calendar,
  LayoutDashboard,
  MoreVertical,
  Pencil,
  Trash2,
  CheckCircle,
  ChevronRight,
  Search,
  Zap,
  CheckCircle2,
  Home,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import { format, differenceInCalendarDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { notifyError } from "@/lib/errors";
import { sprintSchema, firstZodMessage } from "@/lib/validation";

type SprintRow = {
  id: string;
  title: string;
  goal: string | null;
  start_date: string | null;
  end_date: string | null;
  finished_at: string | null;
  status: string | null;
  user_id: string;
  project_id: string;
};

type TaskRow = { id: string; sprint_id: string | null; status: string };

export default function Sprints() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SprintRow | null>(null);
  const [newSprint, setNewSprint] = useState({ title: "", goal: "", start_date: "", end_date: "" });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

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
      return (data ?? []) as SprintRow[];
    },
    enabled: !!projectId,
  });

  // Progress metrics per sprint
  const { data: tasks = [] } = useQuery({
    queryKey: ["sprint_tasks_summary", projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("id, sprint_id, status")
        .eq("project_id", projectId!)
        .not("sprint_id", "is", null);
      return (data ?? []) as TaskRow[];
    },
    enabled: !!projectId,
  });

  const progressFor = (sprintId: string) => {
    const items = tasks.filter((t) => t.sprint_id === sprintId);
    const total = items.length;
    const done = items.filter((t) => t.status === "done").length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    return { total, done, pct };
  };

  const createMutation = useMutation({
    mutationFn: async (data: typeof newSprint) => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Sua sessão expirou. Entre novamente.");
      const parsed = sprintSchema.safeParse(data);
      if (!parsed.success) throw new Error(firstZodMessage(parsed.error));
      const { error } = await supabase.from("sprints").insert({
        title: parsed.data.title,
        goal: parsed.data.goal || null,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date,
        project_id: projectId ?? undefined,
        user_id: uid,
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
    onError: (e) => notifyError(e),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: Partial<SprintRow> & { id: string }) => {
      const { error } = await supabase.from("sprints").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      setEditing(null);
      toast.success("Sprint atualizada!");
    },
    onError: (e) => notifyError(e),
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
    onError: (e) => notifyError(e),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center gap-3">
          <h2 className="text-xl font-semibold">Nenhum projeto selecionado</h2>
          <Button onClick={() => navigate("/dashboard")}>Voltar ao Dashboard</Button>
        </div>
      </AppLayout>
    );
  }

  const filterSearch = (s: SprintRow) =>
    !search.trim() || s.title.toLowerCase().includes(search.toLowerCase());

  const active = sprints.filter((s) => s.status !== "completed").filter(filterSearch);
  const completed = sprints.filter((s) => s.status === "completed").filter(filterSearch);

  const list =
    statusFilter === "completed" ? completed : statusFilter === "active" ? active : null;

  // Days remaining badge (color-coded)
  const daysBadge = (endDate: string | null) => {
    if (!endDate) return null;
    const days = differenceInCalendarDays(new Date(endDate), new Date());
    let cls = "bg-success/10 text-success";
    let label = `${days} dias restantes`;
    if (days < 0) {
      cls = "bg-destructive/10 text-destructive";
      label = `Atrasada há ${Math.abs(days)}d`;
    } else if (days === 0) {
      cls = "bg-destructive/10 text-destructive";
      label = "Termina hoje";
    } else if (days <= 3) {
      cls = "bg-warning/10 text-warning";
    }
    return (
      <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", cls)}>
        {label}
      </span>
    );
  };

  const renderActiveCard = (sprint: SprintRow) => {
    const { total, done, pct } = progressFor(sprint.id);
    return (
      <Card
        key={sprint.id}
        className="flex flex-col bg-card border-border/60 hover:border-primary/40 hover:shadow-md transition-all duration-200 rounded-xl"
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                  <Zap className="h-3 w-3" /> Ativa
                </span>
                {daysBadge(sprint.end_date)}
              </div>
              <CardTitle
                className="text-lg sm:text-xl leading-tight truncate"
                title={sprint.title}
              >
                {sprint.title}
              </CardTitle>
            </div>
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <DropdownMenu>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 -mr-1 rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent side="left">Ações da sprint</TooltipContent>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(sprint)}>
                      <Pencil className="mr-2 h-4 w-4" /> Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() =>
                        updateMutation.mutate({
                          id: sprint.id,
                          status: "completed",
                          finished_at: new Date().toISOString(),
                        })
                      }
                    >
                      <CheckCircle className="mr-2 h-4 w-4 text-success" /> Concluir Sprint
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => deleteMutation.mutate(sprint.id)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-sm text-muted-foreground/90 line-clamp-2 mt-1.5 break-words min-h-[2.5rem]">
            {sprint.goal || "Sem objetivo definido."}
          </p>
        </CardHeader>

        <CardContent className="flex-grow space-y-4">
          {/* Progress */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground/80">Progresso</span>
              <span className="font-semibold tabular-nums text-foreground">
                {done}/{total} tarefas • {pct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Dates */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-secondary/70 px-2.5 py-1.5 rounded-lg w-fit max-w-full">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap truncate">
              {sprint.start_date ? format(new Date(sprint.start_date), "dd/MM", { locale: ptBR }) : "-"}{" "}
              até{" "}
              {sprint.end_date ? format(new Date(sprint.end_date), "dd/MM", { locale: ptBR }) : "-"}
            </span>
          </div>
        </CardContent>

        <CardFooter className="border-t border-border/60 pt-4">
          <Button
            className="w-full transition-all duration-200"
            onClick={() =>
              navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)
            }
          >
            <LayoutDashboard className="mr-2 h-4 w-4" /> Quadro de Tarefas
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const renderCompletedRow = (sprint: SprintRow) => (
    <div
      key={sprint.id}
      className="flex items-center gap-3 p-3 sm:p-4 bg-card border border-border/60 rounded-xl hover:border-success/40 hover:shadow-sm transition-all duration-200"
    >
      <div className="h-9 w-9 shrink-0 rounded-full bg-success/10 text-success flex items-center justify-center">
        <CheckCircle2 className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-sm text-foreground truncate" title={sprint.title}>
          {sprint.title}
        </h4>
        <p className="text-xs text-muted-foreground">
          Concluída em{" "}
          {sprint.finished_at
            ? format(new Date(sprint.finished_at), "dd 'de' MMM, yyyy", { locale: ptBR })
            : "—"}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 transition-colors"
        onClick={() => navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)}
      >
        Ver histórico <ChevronRight className="ml-1 h-4 w-4" />
      </Button>
    </div>
  );

  return (
    <AppLayout>
      <div className="flex flex-col gap-6 sm:gap-8 animate-fade-in">
        {/* Breadcrumb + header */}
        <div className="flex flex-col gap-4">
          <nav className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground">
            <button
              onClick={() => navigate("/dashboard")}
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <Home className="h-3.5 w-3.5" /> Projetos
            </button>
            <ChevronRight className="h-3.5 w-3.5 opacity-60" />
            <span className="text-foreground font-medium truncate max-w-[60vw]">
              {project?.name ?? "Projeto"}
            </span>
            <ChevronRight className="h-3.5 w-3.5 opacity-60" />
            <span className="text-foreground/80">Sprints</span>
          </nav>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate("/dashboard")}
                aria-label="Voltar para projetos"
                className="shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <h1 className="font-display font-bold tracking-tight text-[clamp(1.5rem,3vw,2rem)]">
                  {project?.name ?? "Projeto"}
                </h1>
                <p className="text-sm text-muted-foreground/90 mt-1">
                  Ciclos de trabalho ativos e concluídos
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
              {/* Filters */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar sprint..."
                    className="pl-8 h-9"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-9 w-[130px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    <SelectItem value="active">Ativas</SelectItem>
                    <SelectItem value="completed">Concluídas</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button className="h-9">
                    <Plus className="h-4 w-4 mr-2" /> Nova Sprint
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Criar Sprint</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label>Nome</Label>
                      <Input
                        value={newSprint.title}
                        onChange={(e) => setNewSprint({ ...newSprint, title: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Objetivo</Label>
                      <Textarea
                        value={newSprint.goal}
                        onChange={(e) => setNewSprint({ ...newSprint, goal: e.target.value })}
                        className="resize-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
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
                  <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
                    <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                      Cancelar
                    </Button>
                    <Button
                      onClick={() => createMutation.mutate(newSprint)}
                      disabled={!newSprint.title}
                    >
                      Criar
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="text-sm text-muted-foreground">Carregando...</div>
        ) : (
          <>
            {/* Active sprints (or filtered view) */}
            {(statusFilter === "all" || statusFilter === "active") && (
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-semibold">Sprints Ativas</h2>
                  <span className="bg-primary/10 text-primary text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums">
                    {active.length}
                  </span>
                </div>

                {active.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-center py-14 px-4 bg-card border border-dashed border-border rounded-2xl">
                    <div className="h-14 w-14 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-4">
                      <Zap className="h-6 w-6" />
                    </div>
                    <h3 className="font-semibold text-base">Nenhuma sprint ativa</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mt-1">
                      Comece um novo ciclo de trabalho para organizar as tarefas do seu time.
                    </p>
                    <Button className="mt-5" onClick={() => setDialogOpen(true)}>
                      <Plus className="mr-2 h-4 w-4" /> Criar primeira sprint
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-6">
                    {active.map(renderActiveCard)}
                  </div>
                )}
              </section>
            )}

            {/* Completed sprints */}
            {(statusFilter === "all" || statusFilter === "completed") && completed.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2 pt-4 border-t border-border/60">
                  <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-success" />
                    Sprints Concluídas
                  </h2>
                  <span className="bg-success/10 text-success text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums">
                    {completed.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {completed.map(renderCompletedRow)}
                </div>
              </section>
            )}

            {statusFilter === "completed" && completed.length === 0 && (
              <div className="text-center py-14 bg-card border border-dashed border-border rounded-2xl text-sm text-muted-foreground">
                Nenhuma sprint concluída ainda.
              </div>
            )}
          </>
        )}

        {/* Edit dialog */}
        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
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
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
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
