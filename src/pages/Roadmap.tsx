import { useEffect, useMemo, useState } from "react";
import { isRetiredAccount } from "@/lib/accounts";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useReturnTo } from "@/hooks/useReturnTo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { PersonFilterSelect } from "@/components/PersonFilterSelect";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";
import { useProfileIndex, useProfileMap } from "@/hooks/useProfiles";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { projectSections } from "@/lib/sections";
import { useProject } from "@/hooks/useProject";
import { useGoBack } from "@/hooks/useGoBack";
import { ProjectPicker } from "@/components/ProjectPicker";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { TaskCreateModal, type NewTaskDraft } from "@/components/TaskCreateModal";
import { uploadTaskAttachment } from "@/lib/attachments";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { useMoveToSprint } from "@/hooks/useMoveToSprint";
import { fetchProjectSprints } from "@/lib/team-sprints";
import { ProjectKpis } from "@/components/roadmap/ProjectKpis";
import { SprintTimeline } from "@/components/roadmap/SprintTimeline";
import { VelocityChart } from "@/components/roadmap/VelocityChart";
import { SprintRetrospective } from "@/components/roadmap/SprintRetrospective";
import { CompletedTasksArchive } from "@/components/roadmap/CompletedTasksArchive";
import { ProjectBacklog } from "@/components/roadmap/ProjectBacklog";
import { PullFromInboxButton } from "@/components/inbox/PullFromInbox";
import { UpcomingMilestones } from "@/components/roadmap/UpcomingMilestones";
import { notifyError } from "@/lib/errors";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import {
  averageCompletionRate,
  averageSprintDurationDays,
  computeHealthScore,
  computeSprintMetrics,
  sortSprintsChrono,
  type SprintLite,
} from "@/lib/roadmap-metrics";

export default function Roadmap() {
  const { user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const returnTo = useReturnTo();
  const goBack = useGoBack("/dashboard");
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [createOpen, setCreateOpen] = useState(false);
  const [personFilter, setPersonFilter] = useState<PersonFilter>("all");
  const profileMap = useProfileMap();
  const profileIndex = useProfileIndex();
  const [selectedTask, setSelectedTask] = useState<Tables<"roadmap_items"> | null>(null);
  const sprintMove = useMoveToSprint();

  const { data: project } = useProject(projectId);

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints-all", projectId],
    queryFn: async () => {
      // Sprints de que o projeto participa (inclusive as da equipe, com outros projetos).
      const data = await fetchProjectSprints(projectId!);
      return [...data].reverse() as unknown as (SprintLite & { user_id: string })[];
    },
    enabled: !!projectId,
  });

  const { data: projectMembers = [] } = useQuery({
    queryKey: ["project_members", projectId],
    queryFn: async () => {
      if (!projectId) return [];
      const { data, error } = await supabase
        .from("project_members")
        .select("user_id, profiles!project_members_user_id_profiles_fkey(id, email)")
        .eq("project_id", projectId);
      if (error) throw error;
      return data
        .filter((member) => member.profiles?.id && !isRetiredAccount(member.profiles?.email))
        .map((member) => ({
          id: member.profiles?.id,
          email: member.profiles?.email,
        })) as { id: string; email: string | null }[];
    },
    enabled: !!projectId,
  });

  const { data: projectOwnerProfile } = useQuery({
    queryKey: ["project_owner", project?.user_id],
    queryFn: async () => {
      if (!project?.user_id) return null;
      const { data } = await supabase
        .from("profiles")
        .select("id, email")
        .eq("id", project.user_id)
        .single();
      return data;
    },
    enabled: !!project?.user_id,
  });

  const profiles = useMemo(() => {
    const list = [...projectMembers];
    if (projectOwnerProfile && !list.find(p => p.id === projectOwnerProfile.id)) {
      list.push(projectOwnerProfile);
    }
    return list;
  }, [projectMembers, projectOwnerProfile]);

  const { data: items = [] } = useQuery({
    queryKey: ["roadmap_items", projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("project_id", projectId!)
        .order("updated_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!projectId,
  });

  // Link direto para uma tarefa (?task=<id>, usado pelos avisos do sino): abre o detalhe
  // uma vez e tira o parâmetro, para fechar o modal não reabrir.
  const taskParam = searchParams.get("task");
  useEffect(() => {
    if (!taskParam || !items.length) return;
    const found = items.find((i) => i.id === taskParam);
    if (found) setSelectedTask(found);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("task");
        return next;
      },
      { replace: true }
    );
  }, [taskParam, items, setSearchParams]);

  const createMutation = useMutation({
    mutationFn: async ({ draft, imageFile }: { draft: NewTaskDraft; imageFile: File | null }) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const { data: inserted, error } = await supabase
        .from("roadmap_items")
        .insert({
          title: draft.title,
          description: draft.description || null,
          status: "backlog",
          priority: draft.priority,
          difficulty_level: draft.difficulty_level,
          task_type: draft.task_type === "none" ? null : draft.task_type,
          kind: draft.kind === "bug" ? "bug" : "task",
          project_id: projectId,
          user_id: user.id,
          sprint_id: null,
          assignee_id: draft.assignee_id === "none" ? null : draft.assignee_id,
          estimated_minutes: draft.estimated_minutes ? parseInt(draft.estimated_minutes, 10) : null,
          depends_on_task_id: draft.depends_on_task_id,
        })
        .select("id")
        .single();
      if (error) throw error;

      let imageFailed = false;
      if (imageFile) {
        try {
          await uploadTaskAttachment(inserted.id, user.id, imageFile);
        } catch {
          imageFailed = true;
        }
      }
      return { imageFailed };
    },
    onSuccess: ({ imageFailed }) => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] });
      setCreateOpen(false);
      if (imageFailed) {
        toast.error("Tarefa criada, mas o envio da imagem falhou.");
      } else {
        toast.success("Item adicionado ao backlog!");
      }
    },
    onError: (err) => notifyError(err),
  });


  // Derived metrics
  const metricsAll = useMemo(() => {
    const chrono = sortSprintsChrono(sprints as SprintLite[]);
    return chrono.map((s) =>
      computeSprintMetrics(s, items)
    );
  }, [sprints, items]);

  const completedMetrics = useMemo(
    () =>
      metricsAll.filter(
        (m) => m.sprint.status === "completed" || !!m.sprint.finished_at
      ),
    [metricsAll]
  );

  const kpis = useMemo(() => {
    const completedTasks = items.filter((i) => i.status === "done").length;
    const avgDur = averageSprintDurationDays(sprints as SprintLite[]);
    const avgRate = averageCompletionRate(completedMetrics);
    const health = computeHealthScore(completedMetrics);
    return { completedTasks, avgDur, avgRate, health };
  }, [items, sprints, completedMetrics]);

  const backlogItems = useMemo(
    () => items.filter((i) => !i.sprint_id && i.status !== "done" && matchesPerson(i.assignee_id, personFilter, user?.id)),
    [items, personFilter, user?.id]
  );
  const completedItems = useMemo(
    () => items.filter((i) => i.status === "done" && matchesPerson(i.assignee_id, personFilter, user?.id)),
    [items, personFilter, user?.id]
  );
  const personOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const p of profiles) byId.set(p.id, profileMap.get(p.id) ?? p.email ?? "Sem nome");
    for (const i of items) {
      const id = i.assignee_id;
      if (!id || byId.has(id)) continue;
      const email = profileIndex.get(id)?.email;
      if (isRetiredAccount(email)) continue;
      byId.set(id, profileMap.get(id) ?? email ?? "Sem nome");
    }
    return [...byId.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [profiles, items, profileMap, profileIndex]);

  if (!projectId) {
    return (
      <AppLayout>
        <ProjectPicker
          title="Roadmap"
          description="Escolha o projeto para ver o roadmap e o desempenho dele."
          to="/roadmap"
        />
      </AppLayout>
    );
  }

  const canEdit = !!user;
  const isProjectOwner = !!user && !!project && user.id === project.user_id;
  const selectedCanComplete =
    !!selectedTask &&
    !!user &&
    (user.id === selectedTask.user_id ||
      (selectedTask.assignee_id && user.id === selectedTask.assignee_id) ||
      isProjectOwner ||
      !!isAdmin);

  return (
    <AppLayout>
      <div className="flex flex-col gap-6">
        <PageHeader
          title={project?.name ?? <Skeleton className="h-7 w-48" />}
          description="Roadmap e desempenho do projeto"
          onBack={goBack}
        />
        {projectId && <SectionNav items={projectSections(projectId)} label="Telas do projeto" className="-mt-2" />}

        {/* KPIs */}
        <ProjectKpis
          sprintsCount={sprints.length}
          completedTasks={kpis.completedTasks}
          avgDurationDays={kpis.avgDur}
          avgCompletionRate={kpis.avgRate}
          health={kpis.health}
        />
        <p className="-mt-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">
          <span className="font-medium text-muted-foreground">Como o Health Score funciona:</span>{" "}
          média da taxa de conclusão (tarefas concluídas ÷ planejadas) das últimas 3 sprints finalizadas, convertida em nota de 0 a 100.
          Faixas: <span className="text-success font-medium">≥ 80 Saudável</span> ·{" "}
          <span className="text-warning font-medium">60–79 Atenção</span> ·{" "}
          <span className="text-destructive font-medium">&lt; 60 Crítico</span>.
          Sprints em andamento não entram no cálculo.
        </p>

        {/* Timeline */}
        <SprintTimeline metrics={metricsAll} projectId={projectId} />

        {/* Velocity + Retro side by side */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <VelocityChart metrics={completedMetrics} />
          <SprintRetrospective metrics={completedMetrics} />
        </div>

        <div className="-mb-2 flex flex-wrap items-center gap-2">
          <PersonFilterSelect value={personFilter} onChange={setPersonFilter} members={personOptions} />
        </div>

        {/* Archive of completed tasks */}
        <CompletedTasksArchive
          items={completedItems}
          sprints={sprints}
          onOpenTask={(t) => setSelectedTask(items.find((i) => i.id === t.id) ?? null)}
        />

        {/* Backlog + Upcoming */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ProjectBacklog
            items={backlogItems}
            onCreate={() => setCreateOpen(true)}
            extraAction={<PullFromInboxButton projectId={projectId} projectName={project?.name ?? "este projeto"} size="sm" />}
            onOpenTask={(t) => setSelectedTask(items.find((i) => i.id === t.id) ?? null)}
            onPlan={(t) => {
              const full = items.find((i) => i.id === t.id);
              if (full) sprintMove.startMove(full);
            }}
          />
          <UpcomingMilestones
            sprints={sprints as SprintLite[]}
            projectId={projectId}
          />
        </div>
      </div>

      <TaskCreateModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSubmit={(draft, imageFile) => createMutation.mutate({ draft, imageFile })}
        submitting={createMutation.isPending}
        profiles={profiles}
        dependencyOptions={items.map((i) => ({
          id: i.id,
          title: i.title,
          status: i.status,
        }))}

      />

      {sprintMove.dialog}

      <TaskDetailModal
        task={items.find((i) => i.id === selectedTask?.id) ?? selectedTask}
        open={!!selectedTask}
        onOpenChange={(v) => {
          if (v) return;
          setSelectedTask(null);
          if (returnTo) navigate(returnTo);
        }}
        profiles={profiles}
        canEdit={canEdit}
        canComplete={selectedCanComplete}
        queryKey={["roadmap_items", projectId]}
        onUpdated={() => {
          const list = queryClient.getQueryData<Tables<"roadmap_items">[]>(["roadmap_items", projectId]);
          const fresh = list?.find((i) => i.id === selectedTask?.id);
          if (fresh) setSelectedTask(fresh);
        }}
        onOpenTask={(id) => {
          const t = items.find((i) => i.id === id);
          if (t) setSelectedTask(t);
        }}
        onDeleted={() => setSelectedTask(null)}
      />
    </AppLayout>
  );
}
