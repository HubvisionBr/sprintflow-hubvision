import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useGoBack } from "@/hooks/useGoBack";
import {
  CalendarCheck,
  ChevronRight,
  FolderInput,
  FolderPlus,
  Inbox,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MinutesInput } from "@/components/MinutesInput";
import { ProjectCombobox } from "@/components/ProjectCombobox";
import { UserAvatar } from "@/components/UserAvatar";
import { activeProjects } from "@/lib/bugs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  canEditInbox,
  createInboxItem,
  createProjectFromInbox,
  deleteInboxItem,
  fetchInbox,
  filterInbox,
  inboxOrigin,
  moveInboxItems,
  pullInboxToPlanning,
  updateInboxItem,
  usableProjects,
  type InboxItem,
  type InboxWho,
  type ProjectOption,
} from "@/lib/inbox";
import {
  TypeBadge,
  priorityColors,
  priorityLabels,
  taskTypes,
} from "@/lib/task-constants";
import { formatMinutes, parseMinutesInput } from "@/lib/work-time";
import { cn } from "@/lib/utils";

const NONE = "none";

const whoTabs: { value: InboxWho; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "mine", label: "Minhas" },
  { value: "none", label: "A definir" },
];

/**
 * Backlog sem projeto: atividades que ainda não têm projeto. Todos veem; cada pessoa manda
 * um item para um projeto de que participa, ou cria um projeto com os itens escolhidos.
 */
export default function InboxPage() {
  const goBack = useGoBack("/dashboard");
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { data: isAdmin = false } = useIsAdmin();
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useProfiles();
  const profileIndex = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  );

  const {
    data: items = [],
    isPending,
    isError,
  } = useQuery({
    queryKey: ["inbox-items"],
    queryFn: fetchInbox,
    meta: { silent: true },
    retry: false,
  });
  const { data: projects } = useQuery({
    queryKey: ["inbox-projects", userId],
    enabled: !!userId,
    queryFn: async () => {
      const [projectsRes, membersRes] = await Promise.all([
        supabase
          .from("projects")
          .select("id, name, user_id, project_type, status")
          .order("name"),
        supabase
          .from("project_members")
          .select("project_id")
          .eq("user_id", userId!),
      ]);
      if (projectsRes.error) throw projectsRes.error;
      if (membersRes.error) throw membersRes.error;
      return {
        list: (projectsRes.data ?? []) as ProjectOption[],
        memberOf: new Set((membersRes.data ?? []).map((m) => m.project_id)),
      };
    },
  });
  // Só projetos ativos: concluídos e suspensos não recebem atividades novas.
  const myProjects = useMemo(
    () =>
      activeProjects(
        usableProjects(
          projects?.list ?? [],
          projects?.memberOf ?? new Set(),
          userId,
          isAdmin,
        ),
      ),
    [projects, userId, isAdmin],
  );
  const { data: hasPlanning = false } = useQuery({
    queryKey: ["inbox-preparing-planning"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("weekly_plannings")
        .select("id")
        .eq("status", "preparing")
        .maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });

  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    // Itens que saíram da lista deixam de estar marcados.
    setSelected((prev) => {
      const next = new Set(
        [...prev].filter((id) => items.some((i) => i.id === id)),
      );
      return next.size === prev.size ? prev : next;
    });
  }, [items]);
  const [search, setSearch] = useState("");
  const [who, setWho] = useState<InboxWho>("all");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleOpen = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const nameOf = (id: string | null) =>
    id ? profileLabel(profileIndex.get(id), "Alguém") : null;
  const shown = filterInbox(items, { search, who, userId, nameOf });
  const allShown = shown.length > 0 && shown.every((i) => selected.has(i.id));

  const chosen = items.filter((i) => selected.has(i.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const [editing, setEditing] = useState<{ item: InboxItem | null } | null>(
    null,
  );
  const [moving, setMoving] = useState<InboxItem[] | null>(null);
  const [creating, setCreating] = useState<InboxItem[] | null>(null);
  const [removing, setRemoving] = useState<InboxItem | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["inbox-items"] });
    queryClient.invalidateQueries({ queryKey: ["projects"] });
  };

  // Link de aviso ou de Minhas tarefas: ?item=<id> abre e destaca o item; &mandar=1 já abre
  // a janela "Mandar para um projeto".
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedId = searchParams.get("item");
  const [highlight, setHighlight] = useState<string | null>(null);
  useEffect(() => {
    if (!linkedId || isPending) return;
    const item = items.find((i) => i.id === linkedId);
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    next.delete("mandar");
    if (!item) {
      toast.info("Essa atividade já saiu do Backlog sem projeto.");
    } else {
      setSearch("");
      setWho("all");
      setExpanded((prev) => new Set(prev).add(item.id));
      setHighlight(item.id);
      if (searchParams.get("mandar") === "1") setMoving([item]);
      window.setTimeout(() => document.getElementById(`inbox-${item.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
      window.setTimeout(() => setHighlight(null), 4000);
    }
    setSearchParams(next, { replace: true });
  }, [linkedId, isPending, items, searchParams, setSearchParams]);

  const remove = useMutation({
    mutationFn: (id: string) => deleteInboxItem(id),
    onSuccess: () => {
      refresh();
      setRemoving(null);
      toast.success("Item excluído do Backlog sem projeto.");
    },
    onError: (e) => notifyError(e),
  });

  const toPlanning = useMutation({
    mutationFn: (ids: string[]) => pullInboxToPlanning(ids),
    onSuccess: (n) => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      toast.success(
        `${n} ${n === 1 ? "item foi" : "itens foram"} para o planning. Escolha o projeto lá, na aba Atividades.`,
      );
    },
    onError: (e) => notifyError(e),
  });

  return (
    <AppLayout>
      {/* Espaço embaixo: a barra das marcadas e o botão "Semana do time" não cobrem a última linha. */}
      <div className="space-y-5 pb-20">
        <PageHeader
          title="Backlog sem projeto"
          onBack={goBack}
          description="Atividades que ainda não têm projeto. Mande para um projeto de que você participa ou crie um projeto com elas."
        />

        {/* Busca e filtros à esquerda; Novo item na mesma linha, à direita, logo acima da lista. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {items.length > 0 && (
            <>
              <div className="relative min-w-0 sm:w-[300px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar atividade ou pessoa"
                  className="pl-8 pr-8"
                  aria-label="Buscar"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div
                className="flex rounded-lg border bg-card p-0.5"
                role="tablist"
                aria-label="Responsável"
              >
                {whoTabs.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    aria-selected={who === t.value}
                    onClick={() => setWho(t.value)}
                    className={cn(
                      "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none",
                      who === t.value
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <Button
            className="sm:ml-auto"
            onClick={() => setEditing({ item: null })}
          >
            <Plus className="mr-1.5 h-4 w-4" /> Novo item
          </Button>
        </div>

        {isError ? (
          <Card className="p-6 text-center text-sm text-destructive">
            Não foi possível carregar o Backlog sem projeto. Confira se a
            migration <code>20261221000000_backlog_sem_projeto.sql</code> foi
            aplicada.
          </Card>
        ) : isPending ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : items.length === 0 ? (
          <Card className="flex flex-col items-center gap-2 p-10 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium">Nada sem projeto por aqui</p>
            <p className="max-w-md text-sm text-muted-foreground">
              No planning, atividades sem projeto podem vir para cá. Você também
              pode anotar uma ideia em "Novo item" e decidir o projeto depois.
            </p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
              <Checkbox
                checked={
                  allShown
                    ? true
                    : shown.some((i) => selected.has(i.id))
                      ? "indeterminate"
                      : false
                }
                onCheckedChange={(v) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    for (const i of shown) {
                      if (v === true) next.add(i.id);
                      else next.delete(i.id);
                    }
                    return next;
                  })
                }
                aria-label="Marcar todos"
                disabled={shown.length === 0}
              />
              <span className="flex-1">
                {shown.length === items.length
                  ? `${items.length} ${items.length === 1 ? "atividade" : "atividades"}`
                  : `${shown.length} de ${items.length} atividades`}
              </span>
              {expanded.size > 0 ? (
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => setExpanded(new Set())}
                >
                  Fechar todas
                </button>
              ) : (
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => setExpanded(new Set(shown.map((i) => i.id)))}
                >
                  Abrir todas
                </button>
              )}
            </div>
            {shown.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                Nenhuma atividade com esse filtro.
              </p>
            ) : (
              <ul className="divide-y">
                {shown.map((item) => {
                  const assignee = item.assignee_id
                    ? profileIndex.get(item.assignee_id)
                    : null;
                  const editable = canEditInbox(item, userId, isAdmin);
                  const isOpen = expanded.has(item.id);
                  const showPriority =
                    item.priority === "high" || item.priority === "critical";
                  return (
                    <li
                      key={item.id}
                      id={`inbox-${item.id}`}
                      className={cn(
                        "group transition-colors",
                        highlight === item.id && "ring-2 ring-inset ring-primary/40",
                        selected.has(item.id)
                          ? "bg-primary/5"
                          : "hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-center gap-3 px-4 py-2.5">
                        <Checkbox
                          checked={selected.has(item.id)}
                          onCheckedChange={() => toggle(item.id)}
                          aria-label={`Marcar ${item.title}`}
                        />
                        <button
                          type="button"
                          onClick={() => toggleOpen(item.id)}
                          aria-expanded={isOpen}
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ChevronRight
                            className={cn(
                              "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                              isOpen && "rotate-90",
                            )}
                          />
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {item.title}
                          </span>
                          {showPriority && (
                            <span
                              className={cn(
                                "shrink-0 rounded-full border px-2 py-0.5 text-xs",
                                priorityColors[item.priority],
                              )}
                            >
                              {priorityLabels[item.priority]}
                            </span>
                          )}
                          <span className="flex w-[150px] shrink-0 items-center gap-2 text-sm text-muted-foreground max-sm:w-auto">
                            {assignee ? (
                              <UserAvatar
                                profile={assignee}
                                className="h-6 w-6 text-[10px]"
                              />
                            ) : (
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40"
                                aria-hidden
                              >
                                <UserRound className="h-3 w-3" />
                              </span>
                            )}
                            <span className="truncate max-sm:hidden">
                              {assignee ? profileLabel(assignee) : "A definir"}
                            </span>
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2.5 text-muted-foreground hover:text-foreground"
                            onClick={() => setMoving([item])}
                            disabled={myProjects.length === 0}
                            title="Mandar para um projeto"
                          >
                            <FolderInput className="h-4 w-4 sm:mr-1.5" />
                            <span className="max-sm:hidden">Mandar</span>
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground"
                                aria-label="Mais ações"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => setCreating([item])}
                              >
                                <FolderPlus className="mr-2 h-4 w-4" /> Criar
                                projeto com ele
                              </DropdownMenuItem>
                              {editable && (
                                <>
                                  <DropdownMenuItem
                                    onSelect={() => setEditing({ item })}
                                  >
                                    <Pencil className="mr-2 h-4 w-4" /> Editar
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() => setRemoving(item)}
                                  >
                                    <Trash2 className="mr-2 h-4 w-4" /> Excluir
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      {isOpen && (
                        <div className="space-y-2 pb-3 pl-[3.75rem] pr-4 text-sm">
                          <p className="whitespace-pre-wrap break-words text-muted-foreground">
                            {item.description || "Sem descrição."}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <TypeBadge type={item.task_type} />
                            {!showPriority && (
                              <span>
                                Prioridade{" "}
                                {(
                                  priorityLabels[item.priority] ?? item.priority
                                ).toLowerCase()}
                              </span>
                            )}
                            {item.estimated_minutes != null && (
                              <span>
                                Estimativa{" "}
                                {formatMinutes(item.estimated_minutes)}
                              </span>
                            )}
                            <span>{inboxOrigin(item, nameOf)}</span>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
      </div>

      {chosen.length > 0 && (
        <div
          role="toolbar"
          aria-label="Ações nas atividades marcadas"
          className="fixed inset-x-3 bottom-3 z-30 flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-2 shadow-xl animate-in fade-in slide-in-from-bottom-2 sm:inset-x-0 sm:bottom-4 sm:mx-auto sm:w-fit sm:max-w-[calc(100%-1.5rem)]"
        >
          <span className="whitespace-nowrap px-2 text-sm">
            <strong className="tabular-nums">{chosen.length}</strong>{" "}
            {chosen.length === 1 ? "marcada" : "marcadas"}
          </span>
          <span className="hidden h-6 w-px bg-border sm:block" aria-hidden />
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMoving(chosen)}
            disabled={myProjects.length === 0}
          >
            <FolderInput className="mr-1.5 h-4 w-4" /> Mandar para um projeto
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCreating(chosen)}
          >
            <FolderPlus className="mr-1.5 h-4 w-4" /> Criar projeto
          </Button>
          {isAdmin && hasPlanning && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => toPlanning.mutate(chosen.map((i) => i.id))}
              disabled={toPlanning.isPending}
            >
              <CalendarCheck className="mr-1.5 h-4 w-4" /> Puxar para o planning
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={() => setSelected(new Set())}
            aria-label="Desmarcar todas"
            title="Desmarcar todas"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <ItemDialog
        open={!!editing}
        item={editing?.item ?? null}
        userId={userId}
        profiles={profiles.filter(
          (p) => (p as { is_active?: boolean }).is_active !== false,
        )}
        onOpenChange={(v) => !v && setEditing(null)}
        onSaved={refresh}
      />
      <MoveDialog
        items={moving}
        projects={myProjects}
        onOpenChange={(v) => !v && setMoving(null)}
        onDone={refresh}
      />
      <CreateProjectDialog
        items={creating}
        onOpenChange={(v) => !v && setCreating(null)}
        onDone={refresh}
      />
      <AlertDialog
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir "{removing?.title}"?</AlertDialogTitle>
            <AlertDialogDescription>
              O item sai do Backlog sem projeto e não volta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removing && remove.mutate(removing.id)}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}

/** Novo item ou editar um item. */
function ItemDialog({
  open,
  item,
  userId,
  profiles,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  item: InboxItem | null;
  userId: string | null;
  profiles: {
    id: string;
    email: string | null;
    display_name?: string | null;
  }[];
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState(NONE);
  const [estimate, setEstimate] = useState("");
  const [priority, setPriority] = useState("medium");
  const [taskType, setTaskType] = useState(NONE);

  useEffect(() => {
    if (!open) return;
    setTitle(item?.title ?? "");
    setDescription(item?.description ?? "");
    setAssigneeId(item?.assignee_id ?? NONE);
    setEstimate(
      item?.estimated_minutes != null ? String(item.estimated_minutes) : "",
    );
    setPriority(item?.priority ?? "medium");
    setTaskType(item?.task_type ?? NONE);
  }, [open, item]);

  const minutes = estimate.trim() ? parseMinutesInput(estimate) : null;
  const estimateInvalid = estimate.trim() !== "" && minutes == null;
  const canSave = title.trim().length >= 2 && !estimateInvalid && !!userId;
  const people = [...profiles].sort((a, b) =>
    profileLabel(a).localeCompare(profileLabel(b), "pt-BR"),
  );

  const save = useMutation({
    mutationFn: () => {
      const input = {
        title: title.trim(),
        description: description.trim() || null,
        assignee_id: assigneeId === NONE ? null : assigneeId,
        estimated_minutes: minutes,
        priority,
        task_type: taskType === NONE ? null : taskType,
      };
      return item
        ? updateInboxItem(item.id, input)
        : createInboxItem(input, userId!);
    },
    onSuccess: () => {
      onSaved();
      toast.success(
        item ? "Item atualizado." : "Item anotado no Backlog sem projeto.",
      );
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5 text-primary" />{" "}
            {item ? "Editar item" : "Novo item sem projeto"}
          </DialogTitle>
          <DialogDescription>
            Vira tarefa quando for mandado para um projeto.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="inbox-title">
              Título <span className="text-destructive">*</span>
            </Label>
            <Input
              id="inbox-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Criar ambiente da Autonor"
              autoFocus={!item}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inbox-description">Descrição</Label>
            <Textarea
              id="inbox-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Responsável</Label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger>
                  <SelectValue placeholder="A definir" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>A definir</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {profileLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inbox-estimate">Tempo estimado (minutos)</Label>
              <MinutesInput
                id="inbox-estimate"
                value={estimate}
                onChange={setEstimate}
                placeholder="Ex: 120 ou 2h"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Prioridade</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(priorityLabels).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Área</Label>
              <Select value={taskType} onValueChange={setTaskType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sem área</SelectItem>
                  {taskTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={save.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={!canSave || save.isPending}
          >
            {save.isPending ? "Salvando..." : item ? "Salvar" : "Anotar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mandar um ou mais itens para um projeto de que a pessoa participa. */
function MoveDialog({
  items,
  projects,
  onOpenChange,
  onDone,
}: {
  items: InboxItem[] | null;
  projects: ProjectOption[];
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const [projectId, setProjectId] = useState("");
  // Guarda os itens enquanto a janela fecha (senão o texto pisca "0 itens").
  const [shown, setShown] = useState<InboxItem[]>([]);
  useEffect(() => {
    if (items) {
      setProjectId("");
      setShown(items);
    }
  }, [items]);
  const count = shown.length;
  const projectName = projects.find((p) => p.id === projectId)?.name ?? "";

  const move = useMutation({
    mutationFn: () =>
      moveInboxItems(
        items!.map((i) => i.id),
        projectId,
      ),
    onSuccess: (n) => {
      onDone();
      toast.success(
        `${n} ${n === 1 ? "tarefa nova" : "tarefas novas"} no backlog de ${projectName}.`,
      );
      onOpenChange(false);
    },
    onError: (e) => {
      onDone();
      notifyError(e);
    },
  });

  return (
    <Dialog
      open={!!items}
      onOpenChange={(v) => !move.isPending && onOpenChange(v)}
    >
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderInput className="h-5 w-5 text-primary" /> Mandar para um
            projeto
          </DialogTitle>
          <DialogDescription>
            {count === 1
              ? `"${shown[0]?.title}" vira tarefa`
              : `${count} itens viram tarefas`}{" "}
            no backlog do projeto, com o código dele. Se o responsável não
            participa do projeto, entra na equipe.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="inbox-move-project">Projeto</Label>
          <ProjectCombobox
            id="inbox-move-project"
            projects={projects}
            value={projectId}
            onChange={setProjectId}
            emptyText="Nenhum projeto ativo encontrado."
          />
          <p className="text-xs text-muted-foreground">
            Aparecem os projetos ativos de que você participa.
          </p>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={move.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => move.mutate()}
            disabled={!projectId || move.isPending}
          >
            {move.isPending ? "Mandando..." : "Mandar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Criar um projeto novo com os itens marcados. */
function CreateProjectDialog({
  items,
  onOpenChange,
  onDone,
}: {
  items: InboxItem[] | null;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  // Guarda os itens enquanto a janela fecha (senão a lista pisca vazia).
  const [shown, setShown] = useState<InboxItem[]>([]);
  useEffect(() => {
    if (items) {
      setName("");
      setDescription("");
      setShown(items);
    }
  }, [items]);

  const create = useMutation({
    mutationFn: () =>
      createProjectFromInbox(
        name.trim(),
        description.trim(),
        shown.map((i) => i.id),
      ),
    onSuccess: () => {
      onDone();
      toast.success(
        `Projeto "${name.trim()}" criado com ${shown.length} ${shown.length === 1 ? "tarefa" : "tarefas"} no backlog.`,
      );
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Dialog
      open={!!items}
      onOpenChange={(v) => !create.isPending && onOpenChange(v)}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="h-5 w-5 text-primary" /> Criar projeto
          </DialogTitle>
          <DialogDescription>
            Você fica como dono e os itens viram as primeiras tarefas do backlog
            dele.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="inbox-project-name">
              Nome do projeto <span className="text-destructive">*</span>
            </Label>
            <Input
              id="inbox-project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Autonor"
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inbox-project-description">Descrição</Label>
            <Textarea
              id="inbox-project-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">
              Tarefas que entram ({shown.length})
            </p>
            <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-muted-foreground">
              {shown.map((i) => (
                <li key={i.id}>{i.title}</li>
              ))}
            </ul>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={create.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={name.trim().length < 2 || create.isPending}
          >
            {create.isPending ? "Criando..." : "Criar projeto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
