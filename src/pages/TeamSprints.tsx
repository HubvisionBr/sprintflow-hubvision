import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarRange, CheckCircle2, MoreVertical, Pencil, Plus, Search, Trash2, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { planningSections } from "@/lib/sections";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TestingProgressBar } from "@/components/TestingProgressBar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SprintFormDialog } from "@/components/sprints/SprintFormDialog";
import { SprintDetailDialog } from "@/components/sprints/SprintDetailDialog";
import { DeleteSprintDialog } from "@/components/sprints/DeleteSprintDialog";
import { CompleteSprintDialog, type SprintToClose } from "@/components/CompleteSprintDialog";
import { TeamSprintsOverview } from "@/components/sprints/TeamSprintsOverview";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  PHASE_CLASS,
  PHASE_LABEL,
  DEFAULT_STALE_MONTHS,
  conflictsByProject,
  fetchStaleSprintMonths,
  fetchTeamSprints,
  isSprintClosed,
  sprintPhase,
  type TeamSprint,
} from "@/lib/team-sprints";

const shortDate = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd/MM", { locale: ptBR }) : d);

/**
 * Sprints da equipe: todas as sprints (cada uma com um ou mais projetos), linha do tempo
 * das abertas, alerta de projeto em duas sprints ao mesmo tempo e o cadastro.
 */
export default function TeamSprints() {
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TeamSprint | null>(null);
  const [detail, setDetail] = useState<TeamSprint | null>(null);
  const [deleting, setDeleting] = useState<TeamSprint | null>(null);
  const [closing, setClosing] = useState<SprintToClose | null>(null);

  const { data: sprints = [], isPending, isError } = useQuery({ queryKey: ["team-sprints"], queryFn: fetchTeamSprints });
  const { data: isAdmin = false } = useIsAdmin();
  const { data: staleMonths = DEFAULT_STALE_MONTHS } = useQuery({
    queryKey: ["app-settings", "stale-months"],
    queryFn: fetchStaleSprintMonths,
    meta: { silent: true },
    retry: false,
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["team-sprints-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("id, name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const nameOf = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);

  const openSprints = useMemo(
    () => sprints.filter((s) => !isSprintClosed(s)).sort((a, b) => a.start_date.localeCompare(b.start_date)),
    [sprints]
  );

  // Progresso: tarefas de cada sprint aberta (só dos projetos que a pessoa enxerga).
  const { data: progress = new Map<string, { done: number; testing: number; total: number }>() } = useQuery({
    queryKey: ["team-sprints-progress", openSprints.map((s) => s.id).join(",")],
    enabled: openSprints.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("sprint_id, status")
        .in("sprint_id", openSprints.map((s) => s.id));
      if (error) throw error;
      const map = new Map<string, { done: number; testing: number; total: number }>();
      for (const t of data ?? []) {
        const e = map.get(t.sprint_id!) ?? { done: 0, testing: 0, total: 0 };
        e.total++;
        if (t.status === "done") e.done++;
        if (t.status === "testing") e.testing++;
        map.set(t.sprint_id!, e);
      }
      return map;
    },
  });

  // Sprints com projeto em outra sprint ao mesmo tempo (destaque nos cartões).
  const conflictIds = useMemo(
    () => new Set(conflictsByProject(openSprints).flatMap((c) => c.sprints.map((s) => s.id))),
    [openSprints]
  );

  const list = (tab === "open" ? openSprints : sprints.filter(isSprintClosed)).filter(
    (s) => !search.trim() || s.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  const projectChips = (s: TeamSprint) => {
    const names = s.project_ids.map((id) => nameOf.get(id)).filter(Boolean) as string[];
    const hidden = s.project_ids.length - names.length;
    return { names, hidden };
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
        <PageHeader
          title={isAdmin ? "Planning" : "Sprints da equipe"}
          description={`${isAdmin ? "Sprints da equipe: c" : "C"}ada sprint reúne um ou mais projetos. Abra uma sprint para ver os projetos e as tarefas dela.`}
          actions={
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Nova sprint
            </Button>
          }
        />
        {/* O Admin chega aqui pelo Planning; os outros, pelo item "Sprints da equipe" do menu. */}
        {isAdmin && <SectionNav items={planningSections} label="Planning" />}
        </div>

        <TeamSprintsOverview
          openSprints={openSprints}
          nameOf={nameOf}
          counts={progress}
          staleMonths={staleMonths}
          isAdmin={isAdmin}
          onOpen={setDetail}
          onClose={(s) =>
            setClosing({ id: s.id, title: s.title, project_id: s.project_id, start_date: s.start_date, end_date: s.end_date })
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={tab} onValueChange={(v) => setTab(v as "open" | "closed")}>
            <TabsList>
              <TabsTrigger value="open">Abertas ({openSprints.length})</TabsTrigger>
              <TabsTrigger value="closed">Encerradas ({sprints.length - openSprints.length})</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Buscar sprint" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {isError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar as sprints. Confira se a migration <code>20261208000000_sprints_equipe.sql</code> foi aplicada.
          </Card>
        ) : isPending ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-44 rounded-xl" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <CalendarRange className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {search ? "Nenhuma sprint com esse nome." : tab === "open" ? "Nenhuma sprint aberta." : "Nenhuma sprint encerrada ainda."}
            </p>
            {tab === "open" && !search && (
              <Button variant="outline" onClick={() => setFormOpen(true)}>
                <Plus className="mr-2 h-4 w-4" /> Criar a primeira sprint
              </Button>
            )}
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((s) => {
              const phase = sprintPhase(s);
              const p = progress.get(s.id) ?? { done: 0, testing: 0, total: 0 };
              const pct = p.total ? Math.round(((p.done + 0.5 * p.testing) / p.total) * 100) : 0;
              const { names, hidden } = projectChips(s);
              const closed = isSprintClosed(s);
              return (
                <Card
                  key={s.id}
                  className={cn("flex flex-col gap-3 p-4 transition-colors hover:border-primary/40", conflictIds.has(s.id) && "border-destructive/40")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setDetail(s)} className="min-w-0 text-left">
                      <h3 className="truncate font-semibold hover:text-primary">{s.title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {shortDate(s.start_date)} a {shortDate(s.end_date)}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", PHASE_CLASS[phase])}>
                        {PHASE_LABEL[phase]}
                      </span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Ações da sprint">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setDetail(s)}>
                            <Eye className="mr-2 h-4 w-4" /> Ver projetos e tarefas
                          </DropdownMenuItem>
                          {!closed && (
                            <>
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditing(s);
                                  setFormOpen(true);
                                }}
                              >
                                <Pencil className="mr-2 h-4 w-4" /> Editar
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  setClosing({ id: s.id, title: s.title, project_id: s.project_id, start_date: s.start_date, end_date: s.end_date })
                                }
                              >
                                <CheckCircle2 className="mr-2 h-4 w-4" /> Encerrar sprint
                              </DropdownMenuItem>
                            </>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleting(s)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Excluir
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {s.goal && <p className="line-clamp-2 text-sm text-muted-foreground">{s.goal}</p>}

                  <div className="flex flex-wrap gap-1.5">
                    {names.map((n) => (
                      <span key={n} className="rounded-md border bg-muted/50 px-2 py-0.5 text-xs font-medium">
                        {n}
                      </span>
                    ))}
                    {hidden > 0 && (
                      <span className="rounded-md border border-dashed px-2 py-0.5 text-xs text-muted-foreground">
                        +{hidden} {hidden === 1 ? "projeto" : "projetos"}
                      </span>
                    )}
                  </div>

                  {!closed && (
                    <div className="mt-auto space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>
                          {p.done} de {p.total} tarefas{p.testing > 0 && ` · ${p.testing} em teste`}
                        </span>
                        <span className="tabular-nums">{pct}%</span>
                      </div>
                      <TestingProgressBar done={p.done} testing={p.testing} total={p.total} className="h-1.5" />
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <SprintFormDialog
        open={formOpen}
        sprint={editing}
        allSprints={sprints}
        onOpenChange={(v) => {
          setFormOpen(v);
          if (!v) setEditing(null);
        }}
      />
      <SprintDetailDialog sprint={detail} onOpenChange={(v) => !v && setDetail(null)} />
      <DeleteSprintDialog
        sprint={deleting}
        projectCount={deleting?.project_ids.length}
        onOpenChange={(v) => !v && setDeleting(null)}
      />
      <CompleteSprintDialog sprint={closing} onOpenChange={(v) => !v && setClosing(null)} />
    </AppLayout>
  );
}
