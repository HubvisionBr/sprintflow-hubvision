import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useReturnTo } from "@/hooks/useReturnTo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PersonFilterSelect } from "@/components/PersonFilterSelect";
import { matchesPerson, type PersonFilter } from "@/lib/person-filter";
import { isRetiredAccount } from "@/lib/accounts";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useProject } from "@/hooks/useProject";
import { useGoBack } from "@/hooks/useGoBack";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Ban, ClipboardList, Plus, Trash2, Unlock } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { notifyError } from "@/lib/errors";
import { useProfileMap } from "@/hooks/useProfiles";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";
import { MinutesInput } from "@/components/MinutesInput";
import { formatMinutes, parseMinutesInput, workedMinutes } from "@/lib/work-time";
import { useImpedimentActions } from "@/hooks/useImpedimentActions";
import {
  blockedForLabel,
  fetchOpenImpedimentsByProject,
  impedimentCategoryLabel,
  impedimentReasonLabel,
  type Impediment,
} from "@/lib/impediments";

type Entry = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  actual_minutes: number | null;
  actual_hours: number | null;
  created_at: string;
  updated_at: string;
  user_id: string;
  assignee_id?: string | null;
};

const logColumns = [
  { key: "backlog", label: "A fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Fazendo", colorClass: "bg-info" },
  { key: "blocked", label: "Impedida", colorClass: "bg-destructive" },
  { key: "done", label: "Feito", colorClass: "bg-success" },
];

const statusLabels: Record<string, string> = {
  backlog: "A fazer",
  in_progress: "Fazendo",
  blocked: "Impedida",
  done: "Feito",
};

function EntryDialog({
  open,
  onOpenChange,
  entry,
  defaultStatus,
  loading,
  onSubmit,
  onDelete,
  impediment,
  onBlock,
  onResolve,
  demand,
  onOpenDemand,
  onCreateDemand,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entry: Entry | null;
  defaultStatus: string;
  loading?: boolean;
  onSubmit: (data: { title: string; description: string; status: string; actual_minutes: number | null }) => void;
  onDelete?: () => void;
  /** Impedimento aberto da atividade, se estiver Impedida. */
  impediment?: Impediment | null;
  onBlock?: () => void;
  onResolve?: () => void;
  /** Demanda criada para este impedimento (outra atividade do diário). */
  demand?: { title: string; done: boolean } | null;
  onOpenDemand?: () => void;
  onCreateDemand?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState(defaultStatus);
  const [minutes, setMinutes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isEditing = !!entry;

  useEffect(() => {
    if (!open) return;
    setTitle(entry?.title ?? "");
    setDescription(entry?.description ?? "");
    setStatus(entry?.status ?? defaultStatus);
    const current = entry ? workedMinutes(entry) : null;
    setMinutes(current != null ? String(current) : "");
  }, [open, entry, defaultStatus]);

  const handleSubmit = () => {
    if (!title.trim()) {
      toast.error("Descreva o que foi feito.");
      return;
    }
    const parsedMinutes = parseMinutesInput(minutes);
    if (minutes.trim() && parsedMinutes == null) {
      toast.error("Não entendi o tempo gasto. Digite os minutos, ex: 90.");
      return;
    }
    if (status === "done" && (parsedMinutes == null || parsedMinutes <= 0)) {
      toast.error('Informe os minutos gastos para marcar como "Feito".');
      return;
    }
    onSubmit({ title: title.trim(), description: description.trim(), status, actual_minutes: parsedMinutes });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{isEditing ? "Editar atividade" : "Nova atividade"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="entry-title">O que você fez / vai fazer?</Label>
              <Input
                id="entry-title"
                placeholder="Ex: Edição de cortes do podcast - ep 3"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="entry-desc">Detalhes (opcional)</Label>
              <Textarea
                id="entry-desc"
                placeholder="Contexto, links, observações..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Status</Label>
                {status === "blocked" ? (
                  // Impedida não se escolhe na lista: entra justificando e sai resolvendo.
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                      <Ban className="h-3.5 w-3.5" />
                      {impediment
                        ? `${impedimentCategoryLabel(impediment.category)} · ${blockedForLabel(impediment.created_at)}`
                        : "Impedida"}
                    </div>
                    {impediment && <p className="mt-1 whitespace-pre-wrap break-words">{impediment.justification}</p>}
                    {demand && onOpenDemand && (
                      <button
                        type="button"
                        onClick={onOpenDemand}
                        className="mt-2 flex w-full min-w-0 items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-primary/10"
                      >
                        <ClipboardList className="h-4 w-4 shrink-0 text-primary" />
                        <span className="shrink-0 text-xs text-muted-foreground">Demanda</span>
                        <span className={`min-w-0 flex-1 truncate font-medium ${demand.done ? "line-through opacity-70" : ""}`}>
                          {demand.title}
                        </span>
                      </button>
                    )}
                    {!demand && impediment && !impediment.demand_task_id && onCreateDemand && (
                      <Button type="button" size="sm" variant="outline" className="mr-2 mt-2" onClick={onCreateDemand}>
                        <ClipboardList className="mr-2 h-4 w-4" /> Criar demanda
                      </Button>
                    )}
                    {onResolve && (
                      <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onResolve}>
                        <Unlock className="mr-2 h-4 w-4" /> Resolver impedimento
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={status} onValueChange={setStatus}>
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {logColumns
                          .filter((c) => c.key !== "blocked")
                          .map((c) => (
                            <SelectItem key={c.key} value={c.key}>
                              {c.label}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    {isEditing && onBlock && entry?.status !== "done" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="text-destructive hover:text-destructive"
                        onClick={onBlock}
                      >
                        <Ban className="mr-2 h-4 w-4" /> Sinalizar impedimento
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="entry-minutes">
                  Minutos gastos {status === "done" && <span className="text-destructive">*</span>}
                </Label>
                <MinutesInput id="entry-minutes" value={minutes} onChange={setMinutes} />
              </div>
            </div>
          </div>
          <DialogFooter className="flex items-center sm:justify-between">
            {isEditing && onDelete ? (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" /> Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
                Cancelar
              </Button>
              <Button onClick={handleSubmit} disabled={loading}>
                {loading ? "Salvando..." : isEditing ? "Salvar" : "Registrar"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta atividade?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                setConfirmDelete(false);
                onDelete?.();
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function ActivityLog() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const returnTo = useReturnTo();
  const goBack = useGoBack("/dashboard");
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const profileMap = useProfileMap();

  const [donePeriod, setDonePeriod] = useState<"all" | "week" | "today">("all");
  const [doneLimit, setDoneLimit] = useState(15);
  const [personFilter, setPersonFilter] = useState<PersonFilter>("all");
  const [dialogEntry, setDialogEntry] = useState<Entry | null | undefined>(undefined); // undefined = closed
  const [dialogDefaultStatus, setDialogDefaultStatus] = useState("backlog");
  const [pendingComplete, setPendingComplete] = useState<{ id: string; title: string } | null>(null);

  const { data: project } = useProject(projectId);

  const { data: openImpediments = new Map<string, Impediment>() } = useQuery({
    queryKey: ["impediments-open", projectId],
    queryFn: () => fetchOpenImpedimentsByProject(projectId!),
    enabled: !!projectId,
  });
  // Membros do projeto: quem pode receber a demanda de um impedimento.
  const { data: members = [] } = useQuery({
    queryKey: ["project_members", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_members")
        .select("user_id, profiles!project_members_user_id_profiles_fkey(id, email)")
        .eq("project_id", projectId!);
      if (error) throw error;
      return (data ?? [])
        .filter((m) => m.profiles?.id)
        .map((m) => ({ id: m.profiles!.id, email: m.profiles!.email as string | null }));
    },
    enabled: !!projectId,
  });
  const impediments = useImpedimentActions({
    statusNames: statusLabels,
    members: members.map((m) => ({ id: m.id, label: profileMap.get(m.id) ?? m.email ?? "Sem nome" })),
    onChanged: () => setDialogEntry(undefined),
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["log-entries", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, title, description, status, actual_minutes, actual_hours, created_at, updated_at, user_id, assignee_id")
        .eq("project_id", projectId!)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
    enabled: !!projectId,
  });

  // Link direto para uma atividade (?task=<id>, usado pelos avisos do sino).
  const taskParam = searchParams.get("task");
  useEffect(() => {
    if (!taskParam || isLoading) return;
    const found = entries.find((e) => e.id === taskParam);
    if (found) setDialogEntry(found);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("task");
        return next;
      },
      { replace: true }
    );
  }, [taskParam, isLoading, entries, setSearchParams]);

  const totalMinutes = useMemo(
    () => entries.reduce((sum, e) => sum + (workedMinutes(e) ?? 0), 0),
    [entries]
  );

  const now = Date.now();
  const periodCutoff =
    donePeriod === "today" ? now - 24 * 60 * 60 * 1000 : donePeriod === "week" ? now - 7 * 24 * 60 * 60 * 1000 : 0;

  // No Diário a pessoa é quem recebeu a atividade; sem responsável, quem registrou.
  const personEntries = entries.filter((e) =>
    matchesPerson(e.assignee_id ?? e.user_id, personFilter, user?.id)
  );
  const personOptions = (() => {
    const byId = new Map<string, string>();
    for (const m of members) {
      if (isRetiredAccount(m.email)) continue;
      byId.set(m.id, profileMap.get(m.id) ?? m.email ?? "Sem nome");
    }
    for (const e of entries) {
      const id = e.assignee_id ?? e.user_id;
      if (id && !byId.has(id) && profileMap.has(id)) byId.set(id, profileMap.get(id)!);
    }
    return [...byId.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  })();

  const doneEntriesAll = personEntries
    .filter((e) => e.status === "done")
    .filter((e) => periodCutoff === 0 || new Date(e.updated_at).getTime() >= periodCutoff);
  const doneVisible = doneEntriesAll.slice(0, doneLimit);
  const doneVisibleIds = new Set(doneVisible.map((e) => e.id));
  const visibleEntries = personEntries.filter((e) => e.status !== "done" || doneVisibleIds.has(e.id));

  const columnCounts: Record<string, number> = {
    backlog: personEntries.filter((e) => e.status === "backlog").length,
    in_progress: personEntries.filter((e) => e.status === "in_progress").length,
    blocked: personEntries.filter((e) => e.status === "blocked").length,
    done: doneEntriesAll.length,
  };

  const upsertEntry = useMutation({
    mutationFn: async (data: {
      id?: string;
      title: string;
      description: string;
      status: string;
      actual_minutes: number | null;
    }) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      if (data.id) {
        const { error } = await supabase
          .from("roadmap_items")
          .update({
            title: data.title,
            description: data.description || null,
            status: data.status,
            actual_minutes: data.actual_minutes,
          })
          .eq("id", data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("roadmap_items").insert({
          project_id: projectId!,
          sprint_id: null,
          title: data.title,
          description: data.description || null,
          status: data.status,
          actual_minutes: data.actual_minutes,
          user_id: user.id,
          assignee_id: user.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      setDialogEntry(undefined);
      toast.success("Salvo!");
    },
    onError: (err) => notifyError(err),
  });

  const changeStatus = useMutation({
    mutationFn: async ({ id, status, actual_minutes }: { id: string; status: string; actual_minutes?: number }) => {
      const patch: { status: string; actual_minutes?: number } =
        actual_minutes !== undefined ? { status, actual_minutes } : { status };
      const { error } = await supabase.from("roadmap_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      queryClient.invalidateQueries({ queryKey: ["done-today"] });
    },
    onError: (err) => notifyError(err),
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      setDialogEntry(undefined);
      toast.success("Excluído.");
    },
    onError: (err) => notifyError(err),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="p-8">Projeto inválido. Volte ao Dashboard.</div>
      </AppLayout>
    );
  }

  const kanbanItems: KanbanItem[] = visibleEntries.map((e) => ({
    id: e.id,
    title: e.title,
    subtitle: profileMap.get(e.assignee_id ?? e.user_id) ?? undefined,
    badge: (() => {
      const mins = workedMinutes(e);
      return mins != null ? { label: `${mins} min`, className: "bg-primary/10 text-primary" } : undefined;
    })(),
    meta: (
      <span>{format(new Date(e.status === "done" ? e.updated_at : e.created_at), "dd MMM", { locale: ptBR })}</span>
    ),
    impediment: (() => {
      const imp = e.status === "blocked" ? openImpediments.get(e.id) : null;
      return imp
        ? {
            since: blockedForLabel(imp.created_at),
            reason: impedimentReasonLabel(imp, profileMap),
            justification: imp.justification,
            demand: (() => {
              const d = imp.demand_task_id ? entries.find((x) => x.id === imp.demand_task_id) : null;
              if (!d) return null;
              const who = profileMap.get(d.assignee_id ?? d.user_id)?.split("@")[0];
              return {
                label: `Demanda${who ? ` · ${who}` : ""}`,
                done: d.status === "done",
                onOpen: () => setDialogEntry(d),
              };
            })(),
          }
        : null;
    })(),
    userId: e.user_id,
    onClick: () => setDialogEntry(e),
  }));

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 px-4 pb-4 pt-2 sm:px-6 md:pt-4 lg:px-8">
        <PageHeader
          title={project ? project.name : <Skeleton className="h-7 w-40" />}
          description={
            <>
              Diário de atividades · {formatMinutes(totalMinutes)} no total · {entries.length}{" "}
              {entries.length === 1 ? "registro" : "registros"}
            </>
          }
          onBack={goBack}
          actions={
            <Button
              onClick={() => {
                setDialogDefaultStatus("backlog");
                setDialogEntry(null);
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Nova atividade
            </Button>
          }
        />

        {!isLoading && entries.length > 0 && (
          <div className="-mt-1 flex flex-wrap items-center gap-2">
            <PersonFilterSelect value={personFilter} onChange={setPersonFilter} members={personOptions} hideNone />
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
                <SelectItem value="all">Tudo</SelectItem>
                <SelectItem value="week">Últimos 7 dias</SelectItem>
                <SelectItem value="today">Hoje</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex-1 min-h-0">
          {!isLoading && entries.length > 0 ? (
            <KanbanBoard
              columns={logColumns}
              items={kanbanItems}
              getItemStatus={(item) => entries.find((e) => e.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => {
                const entry = entries.find((e) => e.id === id);
                if (!entry) return;
                // Entrar em Impedida pede a justificativa; sair dela resolve o impedimento.
                if (status === "blocked") {
                  impediments.startBlock({ ...entry, project_id: projectId });
                  return;
                }
                if (entry.status === "blocked") {
                  impediments.startResolve(entry, openImpediments.get(entry.id) ?? null, status);
                  return;
                }
                if (status === "done") {
                  setPendingComplete({ id: entry.id, title: entry.title });
                  return;
                }
                changeStatus.mutate({ id, status });
              }}
              currentUserId={user?.id}
              getColumnCount={(key) => columnCounts[key] ?? 0}
              renderColumnFooter={(key) => {
                if (key !== "done") return null;
                const total = doneEntriesAll.length;
                const shown = doneVisible.length;
                if (total === 0) return null;
                return (
                  <div className="text-center text-xs text-muted-foreground">
                    <div className="mb-2">
                      Mostrando {shown} de {total}
                    </div>
                    {shown < total && (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => setDoneLimit((n) => n + 15)}
                      >
                        Carregar mais
                      </Button>
                    )}
                  </div>
                );
              }}
            />
          ) : isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Carregando...</div>
          ) : (
            <div className="flex h-full items-center justify-center border-dashed border-2 rounded-xl">
              <p className="text-muted-foreground">Nenhum registro ainda. Clique em "Nova atividade".</p>
            </div>
          )}
        </div>
      </div>

      <EntryDialog
        open={dialogEntry !== undefined}
        onOpenChange={(v) => {
          if (v) return;
          setDialogEntry(undefined);
          if (returnTo) navigate(returnTo);
        }}
        entry={dialogEntry ?? null}
        defaultStatus={dialogDefaultStatus}
        loading={upsertEntry.isPending}
        onSubmit={(data) => upsertEntry.mutate({ id: dialogEntry?.id, ...data })}
        onDelete={dialogEntry ? () => deleteEntry.mutate(dialogEntry.id) : undefined}
        impediment={dialogEntry ? openImpediments.get(dialogEntry.id) ?? null : null}
        demand={(() => {
          const id = dialogEntry ? openImpediments.get(dialogEntry.id)?.demand_task_id : null;
          const d = id ? entries.find((e) => e.id === id) : null;
          return d ? { title: d.title, done: d.status === "done" } : null;
        })()}
        onOpenDemand={() => {
          const id = dialogEntry ? openImpediments.get(dialogEntry.id)?.demand_task_id : null;
          const d = id ? entries.find((e) => e.id === id) : null;
          if (d) setDialogEntry(d);
        }}
        onCreateDemand={
          dialogEntry && impediments.canCreateDemand ? () => impediments.startDemand(dialogEntry) : undefined
        }
        onBlock={dialogEntry ? () => impediments.startBlock({ ...dialogEntry, project_id: projectId }) : undefined}
        onResolve={
          dialogEntry
            ? () => impediments.startResolve(dialogEntry, openImpediments.get(dialogEntry.id) ?? null)
            : undefined
        }
      />

      {impediments.dialogs}

      <CompleteTaskDialog
        open={!!pendingComplete}
        taskTitle={pendingComplete?.title ?? ""}
        loading={changeStatus.isPending}
        onOpenChange={(v) => !v && setPendingComplete(null)}
        onConfirm={(minutes) => {
          if (!pendingComplete) return;
          changeStatus.mutate(
            { id: pendingComplete.id, status: "done", actual_minutes: minutes },
            { onSuccess: () => setPendingComplete(null) }
          );
        }}
      />
    </AppLayout>
  );
}
