import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { projectSections } from "@/lib/sections";
import { PullFromInboxButton } from "@/components/inbox/PullFromInbox";
import { CompleteSprintDialog, type SprintToClose } from "@/components/CompleteSprintDialog";
import { SprintTrophies } from "@/components/SprintTrophies";
import { useProject } from "@/hooks/useProject";
import { useGoBack } from "@/hooks/useGoBack";
import { DeleteSprintDialog } from "@/components/sprints/DeleteSprintDialog";
import { fetchProjectSprints } from "@/lib/team-sprints";
import TeamSprints from "@/pages/TeamSprints";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/DatePicker";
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
  MoreVertical,
  Pencil,
  Trash2,
  CheckCircle,
  ChevronRight,
  Search,
  CheckCircle2,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { format, differenceInCalendarDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn, parseLocalDate } from "@/lib/utils";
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
  /** Projetos da sprint (a sprint da equipe pode ter vários). */
  sprint_projects?: { project_id: string }[] | null;
};

type TaskRow = { id: string; sprint_id: string | null; status: string };

export default function Sprints() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard");
  const [trophySprint, setTrophySprint] = useState<{ id: string; title: string } | null>(null);
  const [closingSprint, setClosingSprint] = useState<SprintToClose | null>(null);
  const [deletingSprint, setDeletingSprint] = useState<SprintRow | null>(null);
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SprintRow | null>(null);
  const [newSprint, setNewSprint] = useState({ title: "", goal: "", start_date: "", end_date: "" });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: project } = useProject(projectId);

  const { data: sprints = [], isLoading } = useQuery({
    queryKey: ["sprints", projectId],
    // Inclui as sprints da equipe de que o projeto participa.
    queryFn: async () => (await fetchProjectSprints(projectId!)) as unknown as SprintRow[],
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
    mutationFn: async ({ id, ...data }: Pick<SprintRow, "id" | "title" | "goal" | "start_date" | "end_date">) => {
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

  // Fora de um projeto: a tela das sprints da equipe (todas as sprints, vários projetos).
  if (!projectId) return <TeamSprints />;

  const filterSearch = (s: SprintRow) =>
    !search.trim() || s.title.toLowerCase().includes(search.toLowerCase());

  const active = sprints.filter((s) => s.status !== "completed").filter(filterSearch);
  const completed = sprints.filter((s) => s.status === "completed").filter(filterSearch);

  const list =
    statusFilter === "completed" ? completed : statusFilter === "active" ? active : null;

  // Days remaining badge (color-coded)
  const daysBadge = (endDate: string | null) => {
    if (!endDate) return null;
    const days = differenceInCalendarDays(parseLocalDate(endDate)!, new Date());
    let cls = "bg-success/10 text-success";
    let label = `${days} ${days === 1 ? "dia restante" : "dias restantes"}`;
    if (days < 0) {
      cls = "bg-destructive/10 text-destructive";
      label = `Atrasada há ${Math.abs(days)} ${Math.abs(days) === 1 ? "dia" : "dias"}`;
    } else if (days === 0) {
      cls = "bg-destructive/10 text-destructive";
      label = "Termina hoje";
    } else if (days <= 3) {
      cls = "bg-warning/10 text-warning";
    }
    return (
      <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap", cls)}>
        {label}
      </span>
    );
  };

  // Sprint da equipe: mostra que outros projetos também estão nela.
  const teamBadge = (sprint: SprintRow) => {
    const n = sprint.sprint_projects?.length ?? 1;
    if (n <= 1) return null;
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
        title="Sprint da equipe: gerencie os projetos em Sprints da equipe"
      >
        <Users className="h-3 w-3" /> Equipe · {n} projetos
      </span>
    );
  };

  const renderActiveCard = (sprint: SprintRow) => {
    const { total, done, pct } = progressFor(sprint.id);
    return (
      <Card
        key={sprint.id}
        className="flex flex-col transition-colors hover:border-primary"
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  Ativa
                </span>
                {teamBadge(sprint)}
                {daysBadge(sprint.end_date)}
              </div>
              <CardTitle
                className="font-display text-lg leading-tight break-words line-clamp-2"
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
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onSelect={() => setEditing(sprint)}>
                      <Pencil className="mr-2 h-4 w-4" /> Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setClosingSprint(sprint)}>
                      <CheckCircle className="mr-2 h-4 w-4 text-success" /> Encerrar sprint
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setDeletingSprint(sprint)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-sm text-muted-foreground line-clamp-2 mt-1.5 break-words min-h-[2.5rem]">
            {sprint.goal || "Sem objetivo definido."}
          </p>
        </CardHeader>

        <CardContent className="flex-grow space-y-4">
          {/* Progress */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">Progresso</span>
              <span className="font-semibold tabular-nums text-foreground">
                {done} de {total} tarefas · {pct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-opacity duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Dates */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap truncate">
              {sprint.start_date ? format(parseLocalDate(sprint.start_date)!, "dd/MM", { locale: ptBR }) : "-"}{" "}
              até{" "}
              {sprint.end_date ? format(parseLocalDate(sprint.end_date)!, "dd/MM", { locale: ptBR }) : "-"}
            </span>
          </div>
        </CardContent>

        <CardFooter className="border-t border-border pt-4">
          <Button
            className="w-full transition-opacity duration-200"
            onClick={() =>
              navigate(`/sprint-board?project=${projectId}&sprint=${sprint.id}`)
            }
          >
            Abrir quadro
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const renderCompletedRow = (sprint: SprintRow) => (
    <div
      key={sprint.id}
      className="flex items-center gap-3 p-3 sm:p-4 bg-card border border-border rounded-xl transition-colors hover:border-primary"
    >
      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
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
        variant="ghost"
        size="sm"
        className="shrink-0 hover:bg-primary/10 hover:text-primary"
        onClick={() => setTrophySprint({ id: sprint.id, title: sprint.title })}
      >
        <Trophy className="mr-1.5 h-4 w-4" /> Troféus
      </Button>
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
      <div className="flex flex-col gap-6">
        <PageHeader
          title={project?.name ?? <Skeleton className="h-7 w-48" />}
          description="Sprints do projeto: ciclos ativos e concluídos."
          onBack={goBack}
          actions={
            <>
              {/* Filters */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar sprint..."
                    className="pl-8 h-10"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-10 w-[140px]">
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
                  <Button>
                    <Plus className="h-4 w-4 mr-2" /> Nova sprint
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Nova sprint</DialogTitle>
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
                        <DatePicker
                          value={newSprint.start_date}
                          onChange={(v) => setNewSprint({ ...newSprint, start_date: v })}
                          placeholder="Data de início"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Fim</Label>
                        <DatePicker
                          value={newSprint.end_date}
                          onChange={(v) => setNewSprint({ ...newSprint, end_date: v })}
                          placeholder="Data de fim"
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
                      Criar sprint
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </>
          }
        />
        {projectId && <SectionNav items={projectSections(projectId)} label="Telas do projeto" className="-mt-2" />}

        <PullFromInboxButton variant="banner" projectId={projectId} projectName={project?.name ?? "este projeto"} />

        {isLoading ? (
          <div className="text-sm text-muted-foreground">Carregando...</div>
        ) : (
          <>
            {/* Active sprints (or filtered view) */}
            {(statusFilter === "all" || statusFilter === "active") && (
              <section className="space-y-4">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-lg font-semibold">Sprints ativas</h2>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {active.length}
                  </span>
                </div>

                {active.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-center py-14 px-4 bg-card border border-dashed border-border rounded-xl">
                    <h3 className="font-semibold text-base">Nenhuma sprint ativa</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mt-1">
                      Comece um novo ciclo de trabalho para organizar as tarefas do seu time.
                    </p>
                    <Button className="mt-5" onClick={() => setDialogOpen(true)}>
                      <Plus className="mr-2 h-4 w-4" /> Criar primeira sprint
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                    {active.map(renderActiveCard)}
                  </div>
                )}
              </section>
            )}

            {/* Completed sprints */}
            {(statusFilter === "all" || statusFilter === "completed") && completed.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-baseline gap-2 pt-4 border-t border-border">
                  <h2 className="text-lg font-semibold">Sprints concluídas</h2>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {completed.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {completed.map(renderCompletedRow)}
                </div>
              </section>
            )}

            {statusFilter === "completed" && completed.length === 0 && (
              <div className="text-center py-14 bg-card border border-dashed border-border rounded-xl text-sm text-muted-foreground">
                Nenhuma sprint concluída ainda.
              </div>
            )}
          </>
        )}

        <SprintTrophies sprint={trophySprint} onOpenChange={(o) => !o && setTrophySprint(null)} />
        <CompleteSprintDialog
          sprint={closingSprint}
          onOpenChange={(o) => !o && setClosingSprint(null)}
          // ao fechar a sprint, só um aviso discreto com atalho para os troféus;
          // quem quiser ver abre, ninguém é interrompido
          onCompleted={(closed) =>
            toast.success("Sprint encerrada", {
              description: closed.title,
              action: {
                label: "Ver troféus",
                onClick: () => setTrophySprint({ id: closed.id, title: closed.title }),
              },
            })
          }
        />

        {/* Edit dialog */}
        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Editar sprint</DialogTitle>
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
                    <DatePicker
                      value={editing.start_date || ""}
                      onChange={(v) => setEditing({ ...editing, start_date: v })}
                      placeholder="Data de início"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Fim</Label>
                    <DatePicker
                      value={editing.end_date || ""}
                      onChange={(v) => setEditing({ ...editing, end_date: v })}
                      placeholder="Data de fim"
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
                    Salvar alterações
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      <DeleteSprintDialog
        sprint={deletingSprint}
        projectCount={deletingSprint?.sprint_projects?.length ?? 1}
        onOpenChange={(v) => !v && setDeletingSprint(null)}
      />
    </AppLayout>
  );
}
