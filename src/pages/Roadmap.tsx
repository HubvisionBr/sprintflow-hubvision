import { useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { TaskCreateModal, type NewTaskDraft } from "@/components/TaskCreateModal";
import { uploadTaskAttachment } from "@/lib/attachments";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { ProjectKpis } from "@/components/roadmap/ProjectKpis";
import { SprintTimeline } from "@/components/roadmap/SprintTimeline";
import { VelocityChart } from "@/components/roadmap/VelocityChart";
import { SprintRetrospective } from "@/components/roadmap/SprintRetrospective";
import { CompletedTasksArchive } from "@/components/roadmap/CompletedTasksArchive";
import { ProjectBacklog } from "@/components/roadmap/ProjectBacklog";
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
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);

  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data } = await supabase
        .from("projects")
        .select("id, name, user_id")
        .eq("id", projectId)
        .single();
      return data;
    },
    enabled: !!projectId,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints-all", projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("sprints")
        .select("id, title, start_date, end_date, finished_at, status, user_id")
        .eq("project_id", projectId!)
        .order("start_date", { ascending: true, nullsFirst: false });
      return (data ?? []) as (SprintLite & { user_id: string })[];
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
        .filter((member: any) => member.profiles?.id)
        .map((member: any) => ({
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
          project_id: projectId,
          user_id: user.id,
          sprint_id: null,
          assignee_id: draft.assignee_id === "none" ? null : draft.assignee_id,
          estimated_hours: draft.estimated_hours ? parseFloat(draft.estimated_hours) : null,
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
      computeSprintMetrics(s, items as any)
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
    const completedTasks = (items as any[]).filter((i) => i.status === "done").length;
    const avgDur = averageSprintDurationDays(sprints as SprintLite[]);
    const avgRate = averageCompletionRate(completedMetrics);
    const health = computeHealthScore(completedMetrics);
    return { completedTasks, avgDur, avgRate, health };
  }, [items, sprints, completedMetrics]);

  const backlogItems = useMemo(
    () => (items as any[]).filter((i) => !i.sprint_id && i.status !== "done"),
    [items]
  );
  const completedItems = useMemo(
    () => (items as any[]).filter((i) => i.status === "done"),
    [items]
  );

  if (!projectId) {
    return (
      <AppLayout>
        <div className="p-8 text-center">
          <p>Nenhum projeto selecionado.</p>
          <Button onClick={() => navigate("/dashboard")} className="mt-4">
            Voltar
          </Button>
        </div>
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
      <div className="flex flex-col gap-6 animate-fade-in">
        {/* Header */}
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
            <h1 className="text-2xl font-bold tracking-tight truncate">
              {project?.name ?? "Projeto"}
            </h1>
            <p className="text-sm text-muted-foreground/90 mt-1">
              Roadmap e performance — trajetória do projeto
            </p>
          </div>
        </div>

        {/* KPIs */}
        <ProjectKpis
          sprintsCount={sprints.length}
          completedTasks={kpis.completedTasks}
          avgDurationDays={kpis.avgDur}
          avgCompletionRate={kpis.avgRate}
          health={kpis.health}
        />
        <p className="text-[11px] leading-relaxed text-muted-foreground/80 -mt-3 px-1">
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

        {/* Archive of completed tasks */}
        <CompletedTasksArchive
          items={completedItems}
          sprints={sprints as any}
          onOpenTask={(t) => setSelectedTask(t)}
        />

        {/* Backlog + Upcoming */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ProjectBacklog
            items={backlogItems}
            onCreate={() => setCreateOpen(true)}
            onOpenTask={(t) => setSelectedTask(t)}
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
        profiles={profiles as any}
        dependencyOptions={(items as any[]).map((i) => ({
          id: i.id,
          title: i.title,
          status: i.status,
        }))}

      />

      <TaskDetailModal
        task={selectedTask}
        open={!!selectedTask}
        onOpenChange={(v) => !v && setSelectedTask(null)}
        profiles={profiles as any}
        canEdit={canEdit}
        canComplete={selectedCanComplete}
        queryKey={["roadmap_items", projectId]}
        onUpdated={() => {
          const list = queryClient.getQueryData<any[]>(["roadmap_items", projectId]);
          const fresh = list?.find((i) => i.id === selectedTask?.id);
          if (fresh) setSelectedTask(fresh);
        }}
        onDeleted={() => setSelectedTask(null)}
      />
    </AppLayout>
  );
}
