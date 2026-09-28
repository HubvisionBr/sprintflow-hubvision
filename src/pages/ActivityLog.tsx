import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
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
import { ArrowLeft, Clock, ListChecks, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { notifyError } from "@/lib/errors";
import { useProfileMap } from "@/hooks/useProfiles";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";

type Entry = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  actual_hours: number | null;
  created_at: string;
  updated_at: string;
  user_id: string;
};

const logColumns = [
  { key: "backlog", label: "A Fazer", colorClass: "bg-muted-foreground" },
  { key: "in_progress", label: "Fazendo", colorClass: "bg-warning" },
  { key: "done", label: "Feito", colorClass: "bg-success" },
];

const statusLabels: Record<string, string> = {
  backlog: "A Fazer",
  in_progress: "Fazendo",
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
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entry: Entry | null;
  defaultStatus: string;
  loading?: boolean;
  onSubmit: (data: { title: string; description: string; status: string; actual_hours: number | null }) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState(defaultStatus);
  const [hours, setHours] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isEditing = !!entry;

  useEffect(() => {
    if (!open) return;
    setTitle(entry?.title ?? "");
    setDescription(entry?.description ?? "");
    setStatus(entry?.status ?? defaultStatus);
    setHours(entry?.actual_hours != null ? String(entry.actual_hours) : "");
  }, [open, entry, defaultStatus]);

  const handleSubmit = () => {
    if (!title.trim()) {
      toast.error("Descreva o que foi feito.");
      return;
    }
    const parsedHours = hours.trim() ? parseFloat(hours.replace(",", ".")) : null;
    if (status === "done" && (parsedHours == null || !Number.isFinite(parsedHours) || parsedHours <= 0)) {
      toast.error('Informe as horas gastas para marcar como "Feito".');
      return;
    }
    onSubmit({ title: title.trim(), description: description.trim(), status, actual_hours: parsedHours });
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {logColumns.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="entry-hours">
                  Horas gastas {status === "done" && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  id="entry-hours"
                  type="number"
                  min="0.1"
                  step="0.1"
                  placeholder="Ex: 2.5"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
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
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const profileMap = useProfileMap();

  const [donePeriod, setDonePeriod] = useState<"all" | "week" | "today">("all");
  const [doneLimit, setDoneLimit] = useState(15);
  const [dialogEntry, setDialogEntry] = useState<Entry | null | undefined>(undefined); // undefined = closed
  const [dialogDefaultStatus, setDialogDefaultStatus] = useState("backlog");
  const [pendingComplete, setPendingComplete] = useState<{ id: string; title: string } | null>(null);

  const { data: project } = useQuery({
    queryKey: ["log-project", projectId],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("id, name").eq("id", projectId!).single();
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["log-entries", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, title, description, status, actual_hours, created_at, updated_at, user_id")
        .eq("project_id", projectId!)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
    enabled: !!projectId,
  });

  const totalHours = useMemo(
    () => Math.round(entries.reduce((sum, e) => sum + (e.actual_hours ? Number(e.actual_hours) : 0), 0) * 10) / 10,
    [entries]
  );

  const now = Date.now();
  const periodCutoff =
    donePeriod === "today" ? now - 24 * 60 * 60 * 1000 : donePeriod === "week" ? now - 7 * 24 * 60 * 60 * 1000 : 0;

  const doneEntriesAll = entries
    .filter((e) => e.status === "done")
    .filter((e) => periodCutoff === 0 || new Date(e.updated_at).getTime() >= periodCutoff);
  const doneVisible = doneEntriesAll.slice(0, doneLimit);
  const doneVisibleIds = new Set(doneVisible.map((e) => e.id));
  const visibleEntries = entries.filter((e) => e.status !== "done" || doneVisibleIds.has(e.id));

  const columnCounts: Record<string, number> = {
    backlog: entries.filter((e) => e.status === "backlog").length,
    in_progress: entries.filter((e) => e.status === "in_progress").length,
    done: doneEntriesAll.length,
  };

  const upsertEntry = useMutation({
    mutationFn: async (data: {
      id?: string;
      title: string;
      description: string;
      status: string;
      actual_hours: number | null;
    }) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      if (data.id) {
        const { error } = await supabase
          .from("roadmap_items")
          .update({
            title: data.title,
            description: data.description || null,
            status: data.status,
            actual_hours: data.actual_hours,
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
          actual_hours: data.actual_hours,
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
    mutationFn: async ({ id, status, actual_hours }: { id: string; status: string; actual_hours?: number }) => {
      const patch: { status: string; actual_hours?: number } =
        actual_hours !== undefined ? { status, actual_hours } : { status };
      const { error } = await supabase.from("roadmap_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] }),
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
    subtitle: profileMap.get(e.user_id) ?? undefined,
    badge:
      e.actual_hours != null
        ? { label: `${e.actual_hours}h`, className: "bg-primary/10 text-primary" }
        : undefined,
    meta: (
      <span>{format(new Date(e.status === "done" ? e.updated_at : e.created_at), "dd MMM", { locale: ptBR })}</span>
    ),
    userId: e.user_id,
    onClick: () => setDialogEntry(e),
  }));

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} aria-label="Voltar">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ListChecks className="h-3.5 w-3.5" /> Diário de atividades
              </div>
              <h1 className="text-2xl font-bold truncate">
                {project ? project.name : <Skeleton className="h-6 w-40" />}
              </h1>
              <p className="text-sm text-muted-foreground inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> {totalHours}h no total · {entries.length}{" "}
                {entries.length === 1 ? "registro" : "registros"}
              </p>
            </div>
          </div>

          <Button
            onClick={() => {
              setDialogDefaultStatus("backlog");
              setDialogEntry(null);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> Nova Atividade
          </Button>
        </div>

        <div className="flex-1 min-h-0">
          {!isLoading && entries.length > 0 ? (
            <KanbanBoard
              columns={logColumns}
              items={kanbanItems}
              getItemStatus={(item) => entries.find((e) => e.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => {
                if (status === "done") {
                  const entry = entries.find((e) => e.id === id);
                  if (entry) setPendingComplete({ id: entry.id, title: entry.title });
                  return;
                }
                changeStatus.mutate({ id, status });
              }}
              currentUserId={user?.id}
              getColumnCount={(key) => columnCounts[key] ?? 0}
              renderColumnHeaderExtra={(key) =>
                key === "done" ? (
                  <Select
                    value={donePeriod}
                    onValueChange={(v: "all" | "today" | "week") => {
                      setDonePeriod(v);
                      setDoneLimit(15);
                    }}
                  >
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tudo</SelectItem>
                      <SelectItem value="week">Últimos 7 dias</SelectItem>
                      <SelectItem value="today">Hoje</SelectItem>
                    </SelectContent>
                  </Select>
                ) : null
              }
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
                        variant="outline"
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
            <div className="p-8 text-center">Carregando...</div>
          ) : (
            <div className="flex h-full items-center justify-center border-dashed border-2 rounded-xl">
              <p className="text-muted-foreground">Nenhum registro ainda. Clique em "Nova Atividade".</p>
            </div>
          )}
        </div>
      </div>

      <EntryDialog
        open={dialogEntry !== undefined}
        onOpenChange={(v) => !v && setDialogEntry(undefined)}
        entry={dialogEntry ?? null}
        defaultStatus={dialogDefaultStatus}
        loading={upsertEntry.isPending}
        onSubmit={(data) => upsertEntry.mutate({ id: dialogEntry?.id, ...data })}
        onDelete={dialogEntry ? () => deleteEntry.mutate(dialogEntry.id) : undefined}
      />

      <CompleteTaskDialog
        open={!!pendingComplete}
        taskTitle={pendingComplete?.title ?? ""}
        loading={changeStatus.isPending}
        onOpenChange={(v) => !v && setPendingComplete(null)}
        onConfirm={(hours) => {
          if (!pendingComplete) return;
          changeStatus.mutate(
            { id: pendingComplete.id, status: "done", actual_hours: hours },
            { onSuccess: () => setPendingComplete(null) }
          );
        }}
      />
    </AppLayout>
  );
}
