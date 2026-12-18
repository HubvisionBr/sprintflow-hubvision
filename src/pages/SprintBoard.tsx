import { useEffect, useMemo, useState } from "react";
import { format, isSameYear } from "date-fns";
import { isRetiredAccount } from "@/lib/accounts";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useReturnTo } from "@/hooks/useReturnTo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

type RoadmapItem = Tables<"roadmap_items">;
type Sprint = Tables<"sprints">;
import { PersonFilterSelect } from "@/components/PersonFilterSelect";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";
import {
  boardSortOptions,
  columnSince,
  isTop,
  loadBoardSort,
  saveBoardSort,
  sortBoard,
  type BoardSort,
} from "@/lib/urgency";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { fireConfetti } from "@/lib/confetti";
import { useProject } from "@/hooks/useProject";
import { useGoBack } from "@/hooks/useGoBack";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/DatePicker";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  Clock,
  Gauge,
  MoreVertical,
  Pencil,
  Trash2,
  CheckCircle2,
  Settings2,
  Ban,
  Unlock,
  ClipboardList,
  ArrowRightLeft,
  Bug,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";
import { SendToTestDialog, type TestPatch } from "@/components/qa/SendToTestDialog";
import { isSelfTest, sentToTestMessage, waitsForQa } from "@/lib/qa";
import { useImpedimentActions } from "@/hooks/useImpedimentActions";
import { useMoveToSprint } from "@/hooks/useMoveToSprint";
import {
  blockedForLabel,
  fetchLinkedTasks,
  fetchOpenImpedimentsByItems,
  fetchOpenImpedimentsByProject,
  impedimentCategoryLabel,
  impedimentReasonLabel,
} from "@/lib/impediments";
import { TaskCreateModal, type NewTaskDraft } from "@/components/TaskCreateModal";
import { uploadTaskAttachment } from "@/lib/attachments";
import {
  statusLabels,
  priorityLabels,
  priorityColors,
  difficultyLabels,
  taskTypeColors,
} from "@/lib/task-constants";
import { useProfileIndex, useProfileMap } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { staleDays, taskKey } from "@/lib/task-key";
import { isClockStopped } from "@/lib/task-clock";
import { useClockById } from "@/hooks/useLiveClocks";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { QA_ONLY_MESSAGE, useIsQa } from "@/hooks/useIsQa";
import { LiveTrophyRace } from "@/components/LiveTrophyRace";

const kanbanColumns = [
  { key: "backlog", label: "A fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Fazendo", colorClass: "bg-info" },
  { key: "testing", label: "Testando", colorClass: "bg-warning" },
  { key: "blocked", label: "Impedida", colorClass: "bg-destructive" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

/** Desde quando a atividade está na coluna, no rodapé do cartão. */
function ColumnDate({ task }: { task: RoadmapItem }) {
  const at = new Date(columnSince(task));
  const day = format(at, isSameYear(at, new Date()) ? "dd/MM" : "dd/MM/yy");
  const done = task.status === "done";
  const column = done ? "Concluída em" : `Em "${statusLabels[task.status] ?? task.status}" desde`;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={`${column} ${format(at, "dd/MM/yyyy 'às' HH:mm")}`}>
      <Clock className="h-3 w-3" aria-hidden />
      {done ? "Concluída" : "Desde"} {day}
    </span>
  );
}

export default function SprintBoard() {
  const { user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const { data: isQa } = useIsQa();
  const clocks = useClockById();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const returnTo = useReturnTo();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const goBack = useGoBack(projectId ? `/sprints?project=${projectId}` : "/sprints");
  const sprintId = searchParams.get("sprint");

  const profileMap = useProfileMap();
  const profileIndex = useProfileIndex();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<RoadmapItem | null>(null);
  const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
  const [donePeriod, setDonePeriod] = useState<"all" | "today" | "week">("all");
  const [onlyBugs, setOnlyBugs] = useState(false);
  const [doneLimit, setDoneLimit] = useState(15);
  const [personFilter, setPersonFilter] = useState<PersonFilter>("all");
  /** Sprint da equipe: as minhas atividades de todos os projetos dela, num quadro só. */
  const [mineOnly, setMineOnly] = useState(false);
  const [boardSort, setBoardSort] = useState<BoardSort>("newest");
  useEffect(() => setBoardSort(loadBoardSort(user?.id)), [user?.id]);
  const [pendingComplete, setPendingComplete] = useState<{ id: string; title: string } | null>(null);
  const [sendingToTest, setSendingToTest] = useState<{ id: string; title: string; handoff?: boolean } | null>(null);


  const { data: sprint } = useQuery({
    queryKey: ["sprint", sprintId],
    queryFn: async () => {
      if (!sprintId) return null;
      const { data, error } = await supabase
        .from("sprints")
        .select("*")
        .eq("id", sprintId)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!sprintId,
  });

  const { data: project } = useProject(projectId);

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

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items", sprintId, projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("sprint_id", sprintId!)
        // Sprint da equipe: o quadro mostra só as tarefas do projeto aberto.
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!sprintId && !!projectId,
  });

  // Outros projetos desta sprint (sprint da equipe): botões para trocar de quadro.
  const { data: sprintProjects = [] } = useQuery({
    queryKey: ["sprint-projects", sprintId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sprint_projects")
        .select("project_id, projects(id, name, task_prefix)")
        .eq("sprint_id", sprintId!);
      if (error) throw error;
      return ((data ?? []) as unknown as { project_id: string; projects: { id: string; name: string; task_prefix: string | null } | null }[])
        .map((r) => ({ id: r.project_id, name: r.projects?.name ?? "Outro projeto", prefix: r.projects?.task_prefix ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    enabled: !!sprintId,
    retry: false,
    meta: { silent: true },
  });

  const showMine = mineOnly && sprintProjects.length > 1 && !!user;
  const mineQuery = useQuery({
    queryKey: ["roadmap_items", sprintId, "mine", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("*")
        .eq("sprint_id", sprintId!)
        .eq("assignee_id", user!.id)
        .not("project_id", "is", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const tasks = data ?? [];
      // Impedimentos e dependências vêm junto: os do projeto aberto não bastam aqui.
      const [impediments, blockers] = await Promise.all([
        fetchOpenImpedimentsByItems(tasks.filter((t) => t.status === "blocked").map((t) => t.id)),
        fetchLinkedTasks(tasks.map((t) => t.depends_on_task_id ?? "")),
      ]);
      return { tasks, impediments, blockers };
    },
    enabled: showMine,
  });
  /** O que o quadro mostra: o projeto aberto ou as minhas de todos os projetos. */
  const boardItems = showMine ? (mineQuery.data?.tasks ?? []) : items;
  const boardLoading = showMine ? mineQuery.isLoading : isLoading;
  const boardError = showMine && mineQuery.isError;

  // Link direto para uma tarefa (?task=<id>, usado por "Minhas tarefas"): abre o detalhe
  // uma vez e tira o parâmetro, para fechar o modal não reabrir.
  const taskParam = searchParams.get("task");
  useEffect(() => {
    if (!taskParam || isLoading) return;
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
  }, [taskParam, isLoading, items, setSearchParams]);

  // Todas as tarefas do projeto (para dependências entre tarefas)
  const { data: projectTasks = [] } = useQuery({
    queryKey: ["project_tasks", projectId],
    queryFn: async () => {
      const { data } = await supabase
        .from("roadmap_items")
        .select("id, title, status")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!projectId,
  });

  // Impedimentos abertos das tarefas do projeto (motivo e há quanto tempo, no cartão).
  const { data: projectImpediments = new Map() } = useQuery({
    queryKey: ["impediments-open", projectId],
    queryFn: () => fetchOpenImpedimentsByProject(projectId!),
    enabled: !!projectId,
  });
  const openImpediments = showMine ? (mineQuery.data?.impediments ?? new Map()) : projectImpediments;
  // Demandas ligadas aos impedimentos abertos (para o link no cartão).
  const demandIds = [...openImpediments.values()].map((i) => i.demand_task_id).filter(Boolean) as string[];
  const { data: demandTasks = new Map() } = useQuery({
    queryKey: ["impediment-demands", demandIds.join(",")],
    queryFn: () => fetchLinkedTasks(demandIds),
    enabled: demandIds.length > 0,
  });

  // Abre o detalhe de qualquer tarefa do projeto (a demanda fica no backlog, fora da sprint).
  const openTaskById = async (id: string) => {
    const local = items.find((i) => i.id === id);
    if (local) return setSelectedTask(local);
    const { data, error } = await supabase.from("roadmap_items").select("*").eq("id", id).maybeSingle();
    if (error) return notifyError(error);
    if (data) setSelectedTask(data);
  };

  const sprintMove = useMoveToSprint({
    // A tarefa saiu desta sprint: fecha o detalhe se estava aberto nela.
    onMoved: (id) => setSelectedTask((cur) => (cur?.id === id ? null : cur)),
  });
  const impediments = useImpedimentActions({
    members: profiles.map((p) => ({ id: p.id, label: profileMap.get(p.id) ?? p.email ?? "Sem nome" })),
  });

  // Pessoas do filtro: membros do projeto + quem aparece como responsável (sprint da equipe).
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

  const taskById = new Map(projectTasks.map((t) => [t.id, t]));
  const getBlocker = (item: { depends_on_task_id?: string | null }) => {
    if (!item?.depends_on_task_id) return null;
    const dep = showMine
      ? mineQuery.data?.blockers.get(item.depends_on_task_id)
      : taskById.get(item.depends_on_task_id);
    if (!dep || dep.status === "done") return null;
    return dep;
  };

  const createMutation = useMutation({
    mutationFn: async ({ data, imageFile }: { data: NewTaskDraft; imageFile: File | null }) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const { data: inserted, error } = await supabase
        .from("roadmap_items")
        .insert({
          title: data.title,
          description: data.description || null,
          status: "backlog",
          priority: data.priority,
          difficulty_level: data.difficulty_level,
          task_type: data.task_type === "none" ? null : data.task_type,
          kind: data.kind === "bug" ? "bug" : "task",
          project_id: projectId,
          sprint_id: sprintId,
          user_id: user.id,
          assignee_id: data.assignee_id === "none" ? null : data.assignee_id,
          estimated_minutes: data.estimated_minutes ? parseInt(data.estimated_minutes, 10) : null,
          depends_on_task_id: data.depends_on_task_id,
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
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId, projectId] });
      queryClient.invalidateQueries({ queryKey: ["sprint_tasks_summary", projectId] });
      queryClient.invalidateQueries({ queryKey: ["project_tasks", projectId] });
      setDialogOpen(false);
      if (imageFailed) {
        toast.error("Tarefa criada, mas o envio da imagem falhou.");
      } else {
        toast.success("Tarefa adicionada!");
      }
    },
    onError: (err) => notifyError(err),
  });

  const handleStatusChange = useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: { id: string } & ({ status: string; actual_minutes?: number } | TestPatch)) => {
      const { error } = await supabase.from("roadmap_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      // O banco grava as datas da mudança; até a lista voltar, vale a hora de agora.
      const at = new Date().toISOString();
      const moved = (list: RoadmapItem[]) =>
        list.map((item) =>
          item.id === variables.id
            ? {
                ...item,
                ...("test_mode" in variables ? { test_mode: variables.test_mode } : {}),
                status: variables.status,
                status_changed_at: at,
                completed_at: variables.status === "done" ? at : null,
              }
            : item
        );
      queryClient.setQueryData<RoadmapItem[]>(["roadmap_items", sprintId, projectId], (items) => (items ? moved(items) : items));
      queryClient.setQueryData<NonNullable<typeof mineQuery.data>>(
        ["roadmap_items", sprintId, "mine", user?.id],
        (mine) => (mine ? { ...mine, tasks: moved(mine.tasks) } : mine)
      );
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      queryClient.invalidateQueries({ queryKey: ["sprint_tasks_summary"] });
      queryClient.invalidateQueries({ queryKey: ["project_tasks"] });
      queryClient.invalidateQueries({ queryKey: ["done-today"] });
      queryClient.invalidateQueries({ queryKey: ["qa-tasks"] });

      // Última tarefa foi para "Concluído": a sprint zerou.
      if (variables.status === "done") {
        const list = queryClient.getQueryData<RoadmapItem[]>(["roadmap_items", sprintId, projectId]) ?? [];
        if (list.some((item) => item.id === variables.id) && list.every((item) => item.status === "done")) {
          fireConfetti();
          toast.success("Sprint zerada! Todas as tarefas concluídas.");
        }
      }
    },
    onError: (err) => notifyError(err),
  });


  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData<RoadmapItem[]>(["roadmap_items", sprintId, projectId], (items) =>
        items?.filter((item) => item.id !== id) ?? items ?? []
      );
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", sprintId] });
      queryClient.invalidateQueries({ queryKey: ["sprint_tasks_summary"] });
      toast.success("Tarefa excluída!");
    },
    onError: (err) => notifyError(err),
  });

  const updateSprintMutation = useMutation({
    mutationFn: async (data: Pick<Sprint, "id" | "title" | "goal" | "start_date" | "end_date">) => {
      const { error } = await supabase
        .from("sprints")
        .update({
          title: data.title,
          goal: data.goal,
          start_date: data.start_date,
          end_date: data.end_date,
        })
        .eq("id", data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprint", sprintId] });
      setEditingSprint(null);
      toast.success("Sprint atualizada!");
    },
    onError: (err) => notifyError(err),
  });

  if (!sprintId || !projectId) {
    return (
      <AppLayout>
        <PageHeader title="Quadro da sprint" />
        <p className="mt-6 text-sm text-muted-foreground">
          Não encontramos esta sprint. Volte aos projetos e abra a sprint por lá.
        </p>
      </AppLayout>
    );
  }

  // Done column filtering (period + pagination)
  const now = Date.now();
  const periodCutoff = donePeriod === "today"
    ? now - 24 * 60 * 60 * 1000
    : donePeriod === "week"
      ? now - 7 * 24 * 60 * 60 * 1000
      : 0;

  const personItems = showMine
    ? boardItems
    : boardItems.filter((i) => matchesPerson(i.assignee_id, personFilter, user?.id));

  const doneItemsAll = sortBoard(
    personItems
      .filter((i) => i.status === "done")
      .filter((i) => periodCutoff === 0 || new Date(columnSince(i)).getTime() >= periodCutoff),
    boardSort
  );
  const doneVisible = doneItemsAll.slice(0, doneLimit);
  const doneVisibleIds = new Set(doneVisible.map((i) => i.id));

  const bugCount = boardItems.filter((i) => i.kind === "bug").length;
  const visibleItems = personItems
    .filter((i) => i.status !== "done" || doneVisibleIds.has(i.id))
    .filter((i) => !onlyBugs || i.kind === "bug");

  const columnCounts: Record<string, number> = {
    backlog: personItems.filter((i) => i.status === "backlog").length,
    in_progress: personItems.filter((i) => i.status === "in_progress").length,
    testing: personItems.filter((i) => i.status === "testing").length,
    blocked: personItems.filter((i) => i.status === "blocked").length,
    done: doneItemsAll.length,
  };

  const canCompleteFor = (itemUserId: string, itemAssigneeId?: string | null) => {
    if (!user) return false;
    const isCreator = user.id === itemUserId;
    const isAssignee = !!itemAssigneeId && user.id === itemAssigneeId;
    const isProjectOwner = !!project && user.id === project.user_id;
    const isSprintOwner = !!sprint && user.id === sprint.user_id;
    return isCreator || isAssignee || isProjectOwner || isSprintOwner || !!isAdmin;
  };

  const blockedToast = (blockerTitle: string) =>
    toast.error(`Esta tarefa depende de "${blockerTitle}" ser concluída antes de iniciar.`);

  const projectById = new Map(sprintProjects.map((p) => [p.id, p]));
  const prefixOf = (item: RoadmapItem) =>
    showMine ? projectById.get(item.project_id ?? "")?.prefix : project?.task_prefix;
  // Em "Minhas", o projeto aberto passa a ser o da atividade (equipe, donos e dependências são
  // dele), sem sair da visão.
  const focusProject = (item: RoadmapItem, taskId?: string) =>
    navigate(`/sprint-board?project=${item.project_id}&sprint=${sprintId}${taskId ? `&task=${taskId}` : ""}`, { replace: true });
  const isOtherProject = (item: RoadmapItem) => !!item.project_id && item.project_id !== projectId;
  const openTask = (item: RoadmapItem) => (isOtherProject(item) ? focusProject(item, item.id) : setSelectedTask(item));
  const startBlock = (item: RoadmapItem) => {
    if (isOtherProject(item)) focusProject(item);
    impediments.startBlock(item);
  };
  const startDemand = (item: RoadmapItem) => {
    if (isOtherProject(item)) focusProject(item);
    impediments.startDemand(item);
  };

  const kanbanItems: KanbanItem[] = sortBoard(visibleItems, boardSort).map((item) => {
    const canComplete = canCompleteFor(item.user_id, item.assignee_id);
    const blocker = getBlocker(item);
    const impediment = openImpediments.get(item.id) ?? null;
    const moveTo = (status: string) => {
      if (status === "blocked") {
        startBlock(item);
        return;
      }
      if (item.status === "blocked") {
        impediments.startResolve(item, impediment, status);
        return;
      }
      if (blocker && item.status === "backlog" && status !== "backlog") {
        blockedToast(blocker.title);
        return;
      }
      if (status === "done" && waitsForQa(item, isAdmin, isQa)) {
        toast.error(QA_ONLY_MESSAGE);
        return;
      }
      if (status === "done") {
        setPendingComplete({ id: item.id, title: item.title });
        return;
      }
      // Testando pede as respostas para o QA e os minutos gastos.
      if (status === "testing") {
        setSendingToTest({ id: item.id, title: item.title });
        return;
      }
      handleStatusChange.mutate({ id: item.id, status });
    };
    return {
      id: item.id,
      title: item.title,
      subtitle: showMine
        ? (projectById.get(item.project_id ?? "")?.name ?? "Outro projeto")
        : item.assignee_id
          ? profileMap.get(item.assignee_id)
          : "Sem responsável",
      badge: {
        label: priorityLabels[item.priority],
        className: priorityColors[item.priority],
      },
      blockedBy: blocker?.title,
      keyLabel: taskKey(prefixOf(item), item.task_number),
      staleDays: staleDays(item.status, item.status_changed_at),
      clock: item.status === "in_progress" ? clocks.get(item.id) : undefined,
      clockStopped: isClockStopped(item),
      impediment:
        item.status === "blocked" && impediment
          ? {
              since: blockedForLabel(impediment.created_at),
              reason: impedimentReasonLabel(impediment, profileMap),
              justification: impediment.justification,
              demand: (() => {
                const d = impediment.demand_task_id ? demandTasks.get(impediment.demand_task_id) : null;
                if (!d) return null;
                const who = d.assignee_id ? profileMap.get(d.assignee_id)?.split("@")[0] : null;
                const key = taskKey(prefixOf(item), d.task_number);
                return {
                  label: ["Demanda", key, who && `· ${who}`].filter(Boolean).join(" "),
                  done: d.status === "done",
                  onOpen: () => openTaskById(d.id),
                };
              })(),
            }
          : null,
      bug: item.kind === "bug",
      selfTest: isSelfTest(item),
      plan: item,
      top: isTop(item),
      tag: item.task_type
        ? { label: item.task_type, className: taskTypeColors[item.task_type] }
        : undefined,

      meta: (
        <>
          <ColumnDate task={item} />
          {item.difficulty_level && (
            <span className="inline-flex items-center gap-1">
              <Gauge className="h-3 w-3" />
              {difficultyLabels[item.difficulty_level]}
            </span>
          )}
        </>
      ),
      userId: item.user_id,
      onClick: () => openTask(item),
      actions: (
        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Ações da tarefa">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48 bg-popover z-50">
              <DropdownMenuLabel>Mover para</DropdownMenuLabel>
              {item.status !== "backlog" && (
                <DropdownMenuItem onClick={() => moveTo("backlog")}>
                  A fazer
                </DropdownMenuItem>
              )}
              {item.status !== "in_progress" && (
                <DropdownMenuItem onClick={() => moveTo("in_progress")}>
                  Fazendo
                </DropdownMenuItem>
              )}
              {item.status !== "testing" && (
                <DropdownMenuItem onClick={() => moveTo("testing")}>
                  Testando
                </DropdownMenuItem>
              )}
              {isSelfTest(item) && (
                <DropdownMenuItem onClick={() => setSendingToTest({ id: item.id, title: item.title, handoff: true })}>
                  <Users className="mr-2 h-4 w-4" /> Passar para o QA
                </DropdownMenuItem>
              )}
              {item.status === "blocked" && impediment && !impediment.demand_task_id && impediments.canCreateDemand && (
                <DropdownMenuItem onClick={() => startDemand(item)}>
                  <ClipboardList className="mr-2 h-4 w-4" /> Criar demanda
                </DropdownMenuItem>
              )}
              {item.status === "blocked" ? (
                <DropdownMenuItem onClick={() => impediments.startResolve(item, impediment)}>
                  <Unlock className="mr-2 h-4 w-4" /> Resolver impedimento
                </DropdownMenuItem>
              ) : item.status !== "done" ? (
                <DropdownMenuItem onClick={() => moveTo("blocked")} className="text-destructive focus:text-destructive">
                  <Ban className="mr-2 h-4 w-4" /> Sinalizar impedimento
                </DropdownMenuItem>
              ) : null}
              {item.status !== "done" && (
                <DropdownMenuItem
                  onSelect={(e) => {
                    if (!canComplete) {
                      e.preventDefault();
                      toast.error("Apenas o criador, o responsável, o dono do projeto ou da sprint pode concluir a tarefa.");
                      return;
                    }
                    moveTo("done");
                  }}
                  className={!canComplete ? "opacity-50" : ""}
                >

                  <CheckCircle2 className="mr-2 h-4 w-4" /> Concluído
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {item.status !== "done" && (
                <DropdownMenuItem onClick={() => sprintMove.startMove(item)}>
                  <ArrowRightLeft className="mr-2 h-4 w-4" /> Mover para outra sprint
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => openTask(item)}>
                <Pencil className="mr-2 h-4 w-4" /> Abrir e editar
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => deleteMutation.mutate(item.id)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" /> Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    };
  });

  const selectedCanEdit = !!selectedTask && !!user;
  const selectedCanComplete = !!selectedTask && canCompleteFor(selectedTask.user_id, selectedTask.assignee_id);

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 px-4 pb-4 pt-2 sm:px-6 md:pt-4 lg:px-8">
        <PageHeader
          title={sprint ? sprint.title : <Skeleton className="h-7 w-40" />}
          description="Quadro de tarefas da sprint"
          onBack={goBack}
          titleExtra={
            sprint && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={() => setEditingSprint(sprint)}
                aria-label="Editar sprint"
                title="Editar sprint"
              >
                <Settings2 className="h-4 w-4" />
              </Button>
            )
          }
          actions={
            <>
              {/* Sprint encerrada já tem os troféus de verdade; a disputa é só enquanto roda. */}
              {sprint && sprint.status !== "completed" && !sprint.finished_at && (
                <LiveTrophyRace sprintId={sprint.id} tasks={items} currentUserId={user?.id} />
              )}
              {(bugCount > 0 || onlyBugs) && (
                <Button
                  variant={onlyBugs ? "default" : "outline"}
                  onClick={() => setOnlyBugs((v) => !v)}
                  aria-pressed={onlyBugs}
                  title={onlyBugs ? "Mostrar todas as tarefas" : "Mostrar só os bugs"}
                >
                  <Bug className="mr-1.5 h-4 w-4" aria-hidden /> Só bugs ({bugCount})
                </Button>
              )}
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                {showMine && project ? `Nova tarefa em ${project.name}` : "Nova tarefa"}
              </Button>
            </>
          }
        />

        {/* Uma linha só: projetos da sprint à esquerda e filtros à direita. */}
        {(sprintProjects.length > 1 || (!boardLoading && boardItems.length > 0)) && (
        <div className="-mt-1 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        {sprintProjects.length > 1 && (
          <nav aria-label="Projetos desta sprint" className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-muted-foreground">Sprint da equipe ·</span>
            {[{ id: "mine", name: "Minhas" }, ...sprintProjects].map((p) => {
              const mine = p.id === "mine";
              const current = mine ? showMine : !showMine && p.id === projectId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setMineOnly(mine);
                    setDoneLimit(15);
                    if (!mine && p.id !== projectId) navigate(`/sprint-board?project=${p.id}&sprint=${sprintId}`);
                  }}
                  aria-current={current ? "page" : undefined}
                  title={mine ? "As suas atividades em todos os projetos desta sprint" : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    current
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  {p.name}
                </button>
              );
            })}
          </nav>
        )}

        {!boardLoading && boardItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 md:ml-auto md:justify-end">
            <Select
              value={boardSort}
              onValueChange={(v: BoardSort) => {
                setBoardSort(v);
                saveBoardSort(user?.id, v);
              }}
            >
              <SelectTrigger className="h-9 w-auto min-w-[10rem] gap-2 text-sm" aria-label="Ordem das atividades">
                <span className="text-muted-foreground">Ordem:</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {boardSortOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!showMine && (
              <PersonFilterSelect value={personFilter} onChange={setPersonFilter} members={personOptions} />
            )}
            <Select
              value={donePeriod}
              onValueChange={(v: "all" | "today" | "week") => {
                setDonePeriod(v);
                setDoneLimit(15);
              }}
            >
              <SelectTrigger className="h-9 w-auto min-w-[10rem] gap-2 text-sm" aria-label="Período das concluídas">
                <span className="text-muted-foreground">Concluídas:</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toda a sprint</SelectItem>
                <SelectItem value="week">Últimos 7 dias</SelectItem>
                <SelectItem value="today">Hoje</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        </div>
        )}

        <div className="flex-1 min-h-0">
          {!boardLoading && boardItems.length > 0 ? (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={(item) => boardItems.find((i) => i.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => {
                const item = boardItems.find((i) => i.id === id);
                if (!item) return;
                // Entrar em Impedida pede a justificativa; sair dela resolve o impedimento.
                if (status === "blocked") {
                  startBlock(item);
                  return;
                }
                if (item.status === "blocked") {
                  impediments.startResolve(item, openImpediments.get(item.id) ?? null, status);
                  return;
                }
                if (status === "done") {
                  setPendingComplete({ id: item.id, title: item.title });
                  return;
                }
                if (status === "testing") {
                  setSendingToTest({ id: item.id, title: item.title });
                  return;
                }
                handleStatusChange.mutate({ id, status });
              }}
              canDrop={(item, colKey) => {
                const orig = boardItems.find((i) => i.id === item.id);
                if (!orig) return false;
                // Impedir é livre; começar (sair de A fazer) ainda exige a dependência concluída.
                if (orig.status === "backlog" && colKey !== "backlog" && colKey !== "blocked" && getBlocker(orig)) return false;
                if (colKey !== "done") return true;
                if (waitsForQa(orig, isAdmin, isQa)) return false;
                return canCompleteFor(orig.user_id, orig.assignee_id);
              }}
              onDropDenied={(item) => {
                const orig = boardItems.find((i) => i.id === item.id);
                const blocker = orig ? getBlocker(orig) : null;
                if (blocker) {
                  blockedToast(blocker.title);
                  return;
                }
                if (orig && waitsForQa(orig, isAdmin, isQa)) {
                  toast.error(QA_ONLY_MESSAGE);
                  return;
                }
                toast.error("Apenas o criador, o responsável, o dono do projeto ou da sprint pode concluir a tarefa.");
              }}

              currentUserId={user?.id}
              getColumnCount={(key) => columnCounts[key] ?? 0}
              renderColumnFooter={(key) => {
                if (key !== "done") return null;
                const total = doneItemsAll.length;
                const shown = doneVisible.length;
                if (total === 0) return null;
                return (
                  <div className="text-center text-xs text-muted-foreground">
                    <div className="mb-2">Mostrando {shown} de {total}</div>
                    {shown < total && (
                      <Button size="sm" className="w-full" onClick={() => setDoneLimit((n) => n + 15)}>
                        Carregar mais
                      </Button>
                    )}
                  </div>
                );
              }}
            />
          ) : boardLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Carregando...</div>
          ) : (
            <div className="flex h-full items-center justify-center border-dashed border-2 rounded-xl">
              <p className="text-sm text-muted-foreground">
                {boardError
                  ? "Não foi possível carregar as suas atividades. Atualize a página."
                  : showMine
                    ? "Você não tem atividades nesta sprint."
                    : "Esta sprint ainda não tem tarefas."}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Novo modal de criação */}
      <TaskCreateModal
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSubmit={(draft, imageFile) => createMutation.mutate({ data: draft, imageFile })}
        submitting={createMutation.isPending}
        profiles={profiles}
        dependencyOptions={projectTasks}

      />

      {/* Novo modal de detalhe com edição inline */}
      <TaskDetailModal
        task={items.find((i) => i.id === selectedTask?.id) ?? selectedTask}
        open={!!selectedTask}
        onOpenChange={(v) => {
          if (v) return;
          setSelectedTask(null);
          if (returnTo) navigate(returnTo);
        }}
        profiles={profiles}
        canEdit={selectedCanEdit}
        canComplete={selectedCanComplete}
        queryKey={["roadmap_items", sprintId, projectId]}
        onUpdated={() => {
          if (showMine) void mineQuery.refetch();
          // Re-sync selectedTask from cache after mutations
          const list = queryClient.getQueryData<RoadmapItem[]>(["roadmap_items", sprintId, projectId]);
          const fresh = list?.find((i) => i.id === selectedTask?.id);
          if (fresh) setSelectedTask(fresh);
          // Tarefa de fora da sprint (ex.: demanda no backlog): busca de novo no banco.
          else if (selectedTask) void openTaskById(selectedTask.id);
        }}
        onOpenTask={openTaskById}
        onDeleted={() => {
          setSelectedTask(null);
          if (showMine) void mineQuery.refetch();
        }}
      />

      {impediments.dialogs}
      {sprintMove.dialog}

      {/* Exige minutos gastos ao concluir a tarefa */}
      <CompleteTaskDialog
        open={!!pendingComplete}
        taskId={pendingComplete?.id}
        taskTitle={pendingComplete?.title ?? ""}
        loading={handleStatusChange.isPending}
        onOpenChange={(v) => !v && setPendingComplete(null)}
        onConfirm={(minutes) => {
          if (!pendingComplete) return;
          handleStatusChange.mutate(
            { id: pendingComplete.id, status: "done", actual_minutes: minutes },
            { onSuccess: () => setPendingComplete(null) }
          );
        }}
      />

      <SendToTestDialog
        task={sendingToTest}
        handoff={!!sendingToTest?.handoff}
        loading={handleStatusChange.isPending}
        onClose={() => setSendingToTest(null)}
        onConfirm={(patch) =>
          sendingToTest &&
          handleStatusChange.mutate(
            { id: sendingToTest.id, ...patch },
            {
              onSuccess: () => {
                setSendingToTest(null);
                toast.success(sentToTestMessage(patch.test_mode));
              },
            }
          )
        }
      />

      {/* Editar Sprint */}
      <Dialog open={!!editingSprint} onOpenChange={(open) => !open && setEditingSprint(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Editar sprint</DialogTitle>
          </DialogHeader>
          {editingSprint && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input
                  value={editingSprint.title}
                  onChange={(e) => setEditingSprint({ ...editingSprint, title: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Objetivo</Label>
                <Textarea
                  value={editingSprint.goal || ""}
                  onChange={(e) => setEditingSprint({ ...editingSprint, goal: e.target.value })}
                  className="resize-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início</Label>
                  <DatePicker
                    value={editingSprint.start_date || ""}
                    onChange={(v) => setEditingSprint({ ...editingSprint, start_date: v })}
                    placeholder="Data de início"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim</Label>
                  <DatePicker
                    value={editingSprint.end_date || ""}
                    onChange={(v) => setEditingSprint({ ...editingSprint, end_date: v })}
                    placeholder="Data de fim"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setEditingSprint(null)}>
                  Cancelar
                </Button>
                <Button onClick={() => updateSprintMutation.mutate(editingSprint)}>Salvar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

