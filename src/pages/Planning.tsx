import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarCheck, CalendarClock, CalendarRange, CheckCircle2, ClipboardList, History, Mic, Sparkles, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { planningSections } from "@/lib/sections";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StartPlanningCard } from "@/components/planning/StartPlanningCard";
import { DraftsStep } from "@/components/planning/DraftsStep";
import { CarryoverStep } from "@/components/planning/CarryoverStep";
import { ReviewStep } from "@/components/planning/ReviewStep";
import { DraftDialog } from "@/components/planning/DraftDialog";
import { FinalizePlanningDialog } from "@/components/planning/FinalizePlanningDialog";
import { PlanningHistory } from "@/components/planning/PlanningHistory";
import { TranscriptStep } from "@/components/planning/TranscriptStep";
import { PlanningPdfButton } from "@/components/planning/PlanningPdfButton";
import { ChangeWeekDialog } from "@/components/planning/ChangeWeekDialog";
import { ParticipantsDialog } from "@/components/planning/ParticipantsDialog";
import { UserAvatar } from "@/components/UserAvatar";
import { EditPlanningDatesDialog } from "@/components/planning/EditPlanningDatesDialog";
import { DaysOffPicker } from "@/components/planning/DaysOffPicker";
import { AiSettingsDialog } from "@/components/planning/AiSettingsDialog";
import { LiveRecorderBar } from "@/components/planning/LiveRecorderBar";
import { GENERAL_LABEL } from "@/lib/meeting";
import type { PlanningData, PlanningProject } from "@/components/planning/planning-context";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { profileLabel, useProfiles, type Profile } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  PLANNING_STATUS_CLASS,
  PLANNING_STATUS_LABEL,
  computeLoads,
  deletePlanning,
  draftIssues,
  fetchCapacityAdjustments,
  fetchDrafts,
  fetchPlannings,
  isIncluded,
  participantsMinutes,
  participantsOf,
  planningPeople,
  supportsParticipants,
  toggleDate,
  updatePlanning,
  planningLabel,
  upcomingWeeks,
  type Planning as PlanningRow,
  type PlanningDraft,
} from "@/lib/planning";
import { DEFAULT_CAPACITY, type WorkCapacity } from "@/lib/work-capacity";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";

/**
 * Planning semanal (só Admin): monta as atividades da semana, decide as pendências da
 * semana anterior, confere a carga de cada pessoa e finaliza.
 */
export default function Planning() {
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin();

  const { data: plannings = [], isPending, isError } = useQuery({
    queryKey: ["plannings"],
    queryFn: fetchPlannings,
    enabled: !!isAdmin,
    meta: { silent: true },
    retry: false,
  });
  const preparing = plannings.find((p) => p.status === "preparing") ?? null;

  if (adminLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20 text-muted-foreground">Verificando permissões...</div>
      </AppLayout>
    );
  }
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeader
            title="Planning"
            description="Monte as atividades da semana, decida o que fica da semana anterior e confira a carga de cada pessoa."
          />
          <SectionNav items={planningSections} label="Planning" />
        </div>

        {isError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar o planning. Confira se a migration <code>20261211000000_planning_semanal.sql</code> foi aplicada.
          </Card>
        ) : isPending ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : preparing ? (
          <PlanningWorkspace planning={preparing} plannings={plannings} />
        ) : (
          <StartPlanningCard plannings={plannings} />
        )}

        {!isError && !isPending && <PlanningHistory plannings={plannings} />}
      </div>
    </AppLayout>
  );
}

/** O planning em preparação: cabeçalho da semana e as três etapas. */
function PlanningWorkspace({ planning, plannings }: { planning: PlanningRow; plannings: PlanningRow[] }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("reuniao");
  const [editing, setEditing] = useState<{ draft: PlanningDraft | null; assignee?: string | null } | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [changeWeek, setChangeWeek] = useState(false);
  const [editDates, setEditDates] = useState(false);
  const [editPeople, setEditPeople] = useState(false);
  // Planning que já está acabando (termina antes da próxima semana que dá para planejar).
  const lateWeek = planning.week_end < upcomingWeeks()[0].start;

  const { data: drafts = [] } = useQuery({ queryKey: ["planning-drafts", planning.id], queryFn: () => fetchDrafts(planning.id) });
  const { data: adjustments = [] } = useQuery({
    queryKey: ["planning-capacity", planning.id],
    queryFn: () => fetchCapacityAdjustments(planning.id),
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["planning-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("id, name, project_type, status").order("name");
      if (error) throw error;
      return (data ?? []) as PlanningProject[];
    },
  });
  const { data: members = [] } = useQuery({
    queryKey: ["planning-members"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_members").select("project_id, user_id");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: profiles = [] } = useProfiles();

  const data: PlanningData = useMemo(() => {
    const membersByProject = new Map<string, Set<string>>();
    for (const m of members) {
      const set = membersByProject.get(m.project_id) ?? new Set<string>();
      set.add(m.user_id);
      membersByProject.set(m.project_id, set);
    }
    const capacities = new Map<string, WorkCapacity>();
    for (const p of profiles as (Profile & Partial<WorkCapacity>)[]) {
      capacities.set(p.id, {
        work_minutes_per_day: p.work_minutes_per_day ?? DEFAULT_CAPACITY.work_minutes_per_day,
        work_days: p.work_days ?? DEFAULT_CAPACITY.work_days,
      });
    }
    const participants = participantsOf(planning);
    return {
      planning,
      participants,
      people: planningPeople(profiles, participants).sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR")),
      drafts,
      projects,
      projectName: new Map(projects.map((p) => [p.id, p.name])),
      plannableProjects: projects.filter((p) => p.project_type !== "log" && (p.status ?? "active") === "active"),
      membersByProject,
      profileIndex: new Map(profiles.map((p) => [p.id, p])),
      capacities,
      adjustments,
    };
  }, [planning, drafts, projects, members, profiles, adjustments]);

  const previous = plannings.find((p) => p.id === planning.previous_planning_id) ?? null;
  const own = drafts.filter((d) => d.kind !== "carryover");
  const carry = drafts.filter((d) => d.kind === "carryover");
  const included = drafts.filter(isIncluded);
  const pending = included.filter((d) => draftIssues(d, data.membersByProject, data.participants).length > 0).length;
  const people = useMemo(
    () => computeLoads(included, data.capacities, planning, new Map()).length,
    [included, data.capacities, planning]
  );

  const totalMinutes = useMemo(
    () =>
      data.participants
        ? participantsMinutes(
            data.people.map((p) => p.id),
            data.capacities,
            planning,
            new Map(adjustments.map((a) => [a.user_id, a.available_minutes]))
          )
        : 0,
    [data, planning, adjustments]
  );

  // Ordem da gravação: os projetos da pauta e, no fim, os Assuntos gerais.
  const recorderTopics = useMemo(
    () => [
      ...(planning.agenda ?? []).map((id) => ({ planningId: planning.id, projectId: id as string | null, name: data.projectName.get(id) ?? "Projeto" })),
      { planningId: planning.id, projectId: null, name: GENERAL_LABEL },
    ],
    [planning.id, planning.agenda, data.projectName]
  );

  // Objetivo da semana: salva ao sair do campo.
  const [notes, setNotes] = useState(planning.notes ?? "");
  useEffect(() => setNotes(planning.notes ?? ""), [planning.notes]);

  const patch = useMutation({
    mutationFn: (p: { days_off_dates?: string[]; notes?: string | null }) => updatePlanning(planning.id, p),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["plannings"] }),
    onError: (e) => notifyError(e),
  });

  const remove = useMutation({
    mutationFn: () => deletePlanning(planning.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plannings"] });
      toast.success("Planning excluído. Nenhuma tarefa foi mexida.");
    },
    onError: (e) => notifyError(e),
  });

  const toggleDayOff = (date: string) => patch.mutate({ days_off_dates: toggleDate(planning.days_off_dates ?? [], date) });

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-2">
              <CalendarCheck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-semibold tabular-nums">Semana {planningLabel(planning.week_start, planning.week_end)}</h2>
                <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", PLANNING_STATUS_CLASS.preparing)}>
                  {PLANNING_STATUS_LABEL.preparing}
                </span>
              </div>
              {lateWeek && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-warning">
                  <AlertTriangle className="h-4 w-4" /> Este planning já está acabando. Use “Trocar semana” ou “Editar datas” para planejar o próximo período.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                {included.length} {included.length === 1 ? "atividade" : "atividades"} · {people} {people === 1 ? "pessoa" : "pessoas"}
                {pending > 0 && <span className="text-warning"> · {pending} a definir</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="icon" onClick={() => setAiOpen(true)} title="Configuração da IA" aria-label="Configuração da IA">
              <Sparkles className="h-4 w-4" />
            </Button>
            <Button variant="outline" onClick={() => setChangeWeek(true)}>
              <CalendarClock className="mr-1.5 h-4 w-4" /> Trocar semana
            </Button>
            <Button variant="outline" onClick={() => setEditDates(true)}>
              <CalendarRange className="mr-1.5 h-4 w-4" /> Editar datas
            </Button>
            <PlanningPdfButton planning={planning} label="PDF da ata" />
            <Button variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Excluir planning
            </Button>
            <Button onClick={() => setFinalizing(true)}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Finalizar planning
            </Button>
          </div>
        </div>

        {supportsParticipants(planning) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
            <span className="text-sm font-medium">Participantes</span>
            {data.participants ? (
              <>
                <span className="flex flex-wrap gap-1.5">
                  {data.people.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pl-0.5 pr-2 text-xs">
                      <UserAvatar profile={p} className="h-5 w-5 text-[9px]" /> {profileLabel(p)}
                    </span>
                  ))}
                </span>
                <span className="text-sm tabular-nums text-muted-foreground">{formatMinutes(totalMinutes)} disponíveis</span>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">Ninguém escolhido ainda: vale o time todo.</span>
            )}
            <Button variant="outline" size="sm" className="ml-auto" onClick={() => setEditPeople(true)}>
              <Users className="mr-1.5 h-4 w-4" /> {data.participants ? "Editar participantes" : "Escolher participantes"}
            </Button>
          </div>
        )}

        <div className="grid gap-4 border-t pt-4 lg:grid-cols-[1fr_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="planning-notes">Objetivo da semana</Label>
            <Input
              id="planning-notes"
              value={notes}
              placeholder="Ex: Entregar a triagem do HoraPoint"
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes.trim() !== (planning.notes ?? "") && patch.mutate({ notes: notes.trim() || null })}
            />
          </div>
          <div className="space-y-1.5 lg:max-w-[30rem]">
            <Label>Feriados / dias sem trabalho</Label>
            <DaysOffPicker
              start={planning.week_start}
              end={planning.week_end}
              value={planning.days_off_dates ?? []}
              onToggle={toggleDayOff}
              disabled={patch.isPending}
            />
          </div>
        </div>
      </Card>

      <LiveRecorderBar topics={recorderTopics} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-auto">
          <TabsTrigger value="reuniao" className="gap-1.5">
            <Mic className="h-4 w-4" /> Reunião
          </TabsTrigger>
          <TabsTrigger value="atividades" className="gap-1.5">
            <ClipboardList className="h-4 w-4" /> Atividades
            <StepCount n={own.length} />
          </TabsTrigger>
          <TabsTrigger value="anterior" className="gap-1.5">
            <History className="h-4 w-4" /> Semana anterior
            <StepCount n={carry.length} />
          </TabsTrigger>
          <TabsTrigger value="revisao" className="gap-1.5">
            <Users className="h-4 w-4" /> Revisão por pessoa
            {pending > 0 && <StepCount n={pending} warn />}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="reuniao" className="mt-4">
          <TranscriptStep data={data} onOpenAiSettings={() => setAiOpen(true)} onGoToActivities={() => setTab("atividades")} />
        </TabsContent>
        <TabsContent value="atividades" className="mt-4">
          <DraftsStep data={data} onEdit={(d) => setEditing({ draft: d })} onNew={() => setEditing({ draft: null })} />
        </TabsContent>
        <TabsContent value="anterior" className="mt-4">
          <CarryoverStep data={data} previousWeekStart={previous?.week_start ?? null} previousWeekEnd={previous?.week_end ?? null} onEdit={(d) => setEditing({ draft: d })} />
        </TabsContent>
        <TabsContent value="revisao" className="mt-4">
          <ReviewStep data={data} onEdit={(d) => setEditing({ draft: d })} onNewFor={(id) => setEditing({ draft: null, assignee: id })} />
        </TabsContent>
      </Tabs>

      <DraftDialog
        data={data}
        open={!!editing}
        draft={editing?.draft ?? null}
        defaultAssignee={editing?.assignee}
        onOpenChange={(v) => !v && setEditing(null)}
      />
      <FinalizePlanningDialog data={data} open={finalizing} onOpenChange={setFinalizing} />
      <AiSettingsDialog open={aiOpen} onOpenChange={setAiOpen} />
      <ChangeWeekDialog planning={planning} plannings={plannings} open={changeWeek} onOpenChange={setChangeWeek} />
      <EditPlanningDatesDialog planning={planning} plannings={plannings} open={editDates} onOpenChange={setEditDates} />
      <ParticipantsDialog planning={planning} plannings={plannings} open={editPeople} onOpenChange={setEditPeople} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o planning da semana {planningLabel(planning.week_start, planning.week_end)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Os rascunhos somem. Nenhuma tarefa é mexida: as puxadas do backlog e as pendências continuam onde estão.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => remove.mutate()}>
              Excluir planning
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StepCount({ n, warn }: { n: number; warn?: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-xs font-semibold tabular-nums",
        warn ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"
      )}
    >
      {n}
    </span>
  );
}
