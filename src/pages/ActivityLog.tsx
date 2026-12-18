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
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useClockById } from "@/hooks/useLiveClocks";
import { PullFromInboxButton } from "@/components/inbox/PullFromInbox";
import { useGoBack } from "@/hooks/useGoBack";
import { Button } from "@/components/ui/button";
import { SelfTestBadge } from "@/components/qa/SelfTestBadge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Ban, ClipboardList, Plus, Trash2, Unlock, UserRound } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { notifyError } from "@/lib/errors";
import { useProfileMap } from "@/hooks/useProfiles";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";
import { MinutesInput } from "@/components/MinutesInput";
import { TimeSpentLines } from "@/components/TaskClockHint";
import { useClockMinutes } from "@/hooks/useClockMinutes";
import { formatMinutes, parseMinutesInput, workedMinutes } from "@/lib/work-time";
import { QaBriefView } from "@/components/qa/QaBriefView";
import { SendToTestDialog, type TestPatch } from "@/components/qa/SendToTestDialog";
import { isSelfTest, sentToTestMessage, type TestMode } from "@/lib/qa";
import { QA_ONLY_MESSAGE, useIsQa } from "@/hooks/useIsQa";
import { canEditLogEntry, logColumns, logMove, logStatusLabels } from "@/lib/activity-log";
import { qaAnswers, readQaBrief } from "@/lib/qa-brief";
import type { Json } from "@/integrations/supabase/types";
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
  qa_reject_count?: number | null;
  qa_last_reject_reason?: string | null;
  qa_brief?: Json | null;
  /** Quem testa em Testando ("qa" ou "self"); vem da migration 20270117000000. */
  test_mode?: string | null;
};

type EntryDraft = {
  title: string;
  description: string;
  status: string;
  actual_minutes: number | null;
  assignee_id?: string;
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
  onHandoff,
  demand,
  onOpenDemand,
  onCreateDemand,
  people,
  defaultAssignee,
  readOnlyOwner,
  testable,
  canApprove,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entry: Entry | null;
  defaultStatus: string;
  loading?: boolean;
  onSubmit: (data: EntryDraft) => void;
  onDelete?: () => void;
  /** Impedimento aberto da atividade, se estiver Impedida. */
  impediment?: Impediment | null;
  onBlock?: () => void;
  onResolve?: () => void;
  /** Teste próprio em Testando: passar para o QA. */
  onHandoff?: () => void;
  /** Demanda criada para este impedimento (outra atividade do diário). */
  demand?: { title: string; done: boolean } | null;
  onOpenDemand?: () => void;
  onCreateDemand?: () => void;
  /** Espaço do time: quem pode ser o responsável. Sem isto, o campo não aparece. */
  people?: { id: string; label: string }[];
  defaultAssignee?: string;
  /** Atividade de outra pessoa no espaço do time: só leitura, com o nome dela. */
  readOnlyOwner?: string | null;
  /** Espaço do time: a atividade pode ir para Testando. */
  testable: boolean;
  /** QA ou Admin: pode tirar de Testando direto para Feito. */
  canApprove: boolean;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState(defaultStatus);
  const [minutes, setMinutes] = useState("");
  const [assignee, setAssignee] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readOnly = !!readOnlyOwner;
  // Total do relógio da atividade, só como referência ao lado do tempo informado.
  const { data: clockMinutes } = useClockMinutes(entry?.id, open);

  const isEditing = !!entry;
  const qaBrief = readQaBrief(entry?.qa_brief);
  const sendingToTest = status === "testing" && entry?.status !== "testing";

  useEffect(() => {
    if (!open) return;
    setTitle(entry?.title ?? "");
    setDescription(entry?.description ?? "");
    setStatus(entry?.status ?? defaultStatus);
    const current = entry ? workedMinutes(entry) : null;
    setMinutes(current != null ? String(current) : "");
    setAssignee(entry ? (entry.assignee_id ?? "") : (defaultAssignee ?? ""));
  }, [open, entry, defaultStatus, defaultAssignee]);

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
    // Quem vai para Testando agora informa o tempo na janela das perguntas.
    if ((status === "done" || (status === "testing" && !sendingToTest)) && (parsedMinutes == null || parsedMinutes <= 0)) {
      toast.error(`Informe os minutos gastos para deixar em "${logStatusLabels[status]}".`);
      return;
    }
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      status,
      actual_minutes: parsedMinutes,
      ...(people && assignee ? { assignee_id: assignee } : {}),
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{readOnly ? "Atividade" : isEditing ? "Editar atividade" : "Nova atividade"}</DialogTitle>
            {readOnly && (
              <DialogDescription>É de {readOnlyOwner}. Só essa pessoa, quem criou ou um Admin pode alterar.</DialogDescription>
            )}
          </DialogHeader>
          <div className="-mx-1 space-y-3 overflow-y-auto px-1 pb-1">
            {testable && entry?.status === "testing" && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                {isSelfTest(entry) ? (
                  <>
                    <p className="font-semibold text-primary">Em teste com você</p>
                    <p className="text-muted-foreground">Testou e deu certo? Mude para Feito. Não conseguiu testar? Passe para o QA.</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-primary">Em teste com o QA</p>
                    <p className="text-muted-foreground">Quando ele aprovar, vai para Feito. Se reprovar, volta para Fazendo.</p>
                  </>
                )}
              </div>
            )}
            {testable &&
              entry &&
              entry.status !== "testing" &&
              entry.status !== "done" &&
              (entry.qa_reject_count ?? 0) > 0 &&
              entry.qa_last_reject_reason && (
                <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
                  <p className="font-semibold text-warning">
                    Reprovada no teste
                    <span className="ml-2 text-xs font-medium">Reprovada {entry.qa_reject_count}x</span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{entry.qa_last_reject_reason}</p>
                </div>
              )}
            {testable && qaAnswers(qaBrief).length > 0 && (
              <details className="rounded-lg border border-border bg-muted/30 p-3 text-sm" open={entry?.status === "testing"}>
                <summary className="cursor-pointer font-semibold">Como testar</summary>
                <QaBriefView brief={qaBrief} className="mt-3" />
              </details>
            )}
            <div className="space-y-2">
              <Label htmlFor="entry-title">O que você fez / vai fazer?</Label>
              <Input
                id="entry-title"
                placeholder="Ex: Edição de cortes do podcast - ep 3"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus={!readOnly}
                disabled={readOnly}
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
                disabled={readOnly}
              />
            </div>
            {people && (
              <div className="space-y-2">
                <Label htmlFor="entry-assignee">Responsável</Label>
                <Select value={assignee} onValueChange={setAssignee} disabled={readOnly}>
                  <SelectTrigger id="entry-assignee">
                    <SelectValue placeholder="A definir" />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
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
                    <Select value={status} onValueChange={setStatus} disabled={readOnly}>
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {logColumns(testable)
                          .filter((c) => c.key !== "blocked")
                          .map((c) => (
                            <SelectItem
                              key={c.key}
                              value={c.key}
                              disabled={c.key === "done" && entry?.status === "testing" && !canApprove && !(entry && isSelfTest(entry))}
                            >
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
                {sendingToTest && (
                  <p className="text-xs text-muted-foreground">A seguir, você diz quem vai testar: você mesmo ou o QA.</p>
                )}
                {entry && isSelfTest(entry) && status === "testing" && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <SelfTestBadge />
                    <span>Você testa. Deu certo? Mude para Feito.</span>
                    {onHandoff && (
                      <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onHandoff}>
                        Passar para o QA
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="entry-minutes">
                  Minutos gastos {status === "done" && <span className="text-destructive">*</span>}
                </Label>
                {readOnly ? (
                  <TimeSpentLines informed={minutes ? Number(minutes) : null} clock={clockMinutes} className="text-sm" />
                ) : (
                  <>
                    <MinutesInput id="entry-minutes" value={minutes} onChange={setMinutes} />
                    {!!clockMinutes && (
                      <p className="text-xs text-muted-foreground">
                        O relógio mediu {formatMinutes(clockMinutes)}. Vale o tempo que você informar.
                      </p>
                    )}
                  </>
                )}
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
                {readOnly ? "Fechar" : "Cancelar"}
              </Button>
              {!readOnly && (
                <Button onClick={handleSubmit} disabled={loading}>
                  {loading ? "Salvando..." : sendingToTest ? "Continuar" : isEditing ? "Salvar" : "Registrar"}
                </Button>
              )}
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
  // Indo para Testando: arrastada (sem draft) ou pela janela, que só é gravada junto com as respostas.
  const [sendingToTest, setSendingToTest] = useState<
    { id: string | null; title: string; minutes?: number | null; draft?: EntryDraft; handoff?: boolean } | null
  >(null);

  const { data: project } = useProject(projectId);
  const { data: isAdmin = false } = useIsAdmin();
  const clocks = useClockById();
  const { data: isQa = false } = useIsQa();
  const canApprove = isAdmin || isQa;
  // Espaço do time: todos veem tudo, mas cada um altera só o que é seu (o banco também confere).
  const shared = !!project?.is_shared;
  const ownerOf = (e: Entry) => (shared ? (e.assignee_id ?? null) : (e.assignee_id ?? e.user_id));
  const canEdit = (e: Entry) => canEditLogEntry(e, { shared, isAdmin, userId: user?.id });
  const denyEdit = () => toast.error("Essa atividade é de outra pessoa. Só ela, quem criou ou um Admin pode alterar.");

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
    statusNames: logStatusLabels,
    members: members.map((m) => ({ id: m.id, label: profileMap.get(m.id) ?? m.email ?? "Sem nome" })),
    onChanged: () => setDialogEntry(undefined),
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["log-entries", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, title, description, status, actual_minutes, actual_hours, created_at, updated_at, user_id, assignee_id, qa_reject_count, qa_last_reject_reason, qa_brief, test_mode")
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
    matchesPerson(ownerOf(e), personFilter, user?.id)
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
    testing: personEntries.filter((e) => e.status === "testing").length,
    blocked: personEntries.filter((e) => e.status === "blocked").length,
    done: doneEntriesAll.length,
  };

  const upsertEntry = useMutation({
    mutationFn: async (
      data: EntryDraft & { id?: string; qa_brief?: TestPatch["qa_brief"]; test_mode?: TestMode; fromClock?: boolean }
    ) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      if (data.id) {
        const { error } = await supabase
          .from("roadmap_items")
          .update({
            title: data.title,
            description: data.description || null,
            status: data.status,
            // Aceitou o relógio: quem preenche é o banco.
            ...(data.fromClock ? {} : { actual_minutes: data.actual_minutes }),
            ...(data.qa_brief ? { qa_brief: data.qa_brief } : {}),
            ...(data.test_mode ? { test_mode: data.test_mode } : {}),
            ...(data.assignee_id ? { assignee_id: data.assignee_id } : {}),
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
          ...(data.qa_brief ? { qa_brief: data.qa_brief } : {}),
          ...(data.test_mode ? { test_mode: data.test_mode } : {}),
          user_id: user.id,
          assignee_id: data.assignee_id ?? user.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: (_d, { status, test_mode }) => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      if (shared) queryClient.invalidateQueries({ queryKey: ["qa-tasks"] });
      setDialogEntry(undefined);
      setSendingToTest(null);
      toast.success(status === "testing" && test_mode ? sentToTestMessage(test_mode) : "Salvo!");
    },
    onError: (err) => notifyError(err),
  });

  const changeStatus = useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: {
      id: string;
      status: string;
      actual_minutes?: number;
      qa_brief?: TestPatch["qa_brief"];
      test_mode?: TestMode;
    }) => {
      const { error } = await supabase.from("roadmap_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, { status, test_mode }) => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      queryClient.invalidateQueries({ queryKey: ["done-today"] });
      if (shared) queryClient.invalidateQueries({ queryKey: ["qa-tasks"] });
      if (status === "testing") toast.success(sentToTestMessage(test_mode ?? "qa"));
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
    selfTest: isSelfTest(e),
    clock: e.status === "in_progress" ? clocks.get(e.id) : undefined,
    subtitle: profileMap.get(ownerOf(e) ?? "") ?? (shared ? "A definir" : undefined),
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
              {shared ? "Atividades únicas do time, sem projeto" : "Diário de atividades"} · {formatMinutes(totalMinutes)} no total · {entries.length}{" "}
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

        {shared && <PullFromInboxButton variant="banner" shared projectId={projectId} projectName={project!.name} />}

        {!isLoading && entries.length > 0 && (
          <div className="-mt-1 flex flex-wrap items-center gap-2">
            <PersonFilterSelect value={personFilter} onChange={setPersonFilter} members={personOptions} hideNone={!shared} />
            {shared && (
              <Button
                variant="outline"
                aria-pressed={personFilter === "me"}
                className={`h-9 ${personFilter === "me" ? "border-primary text-primary" : ""}`}
                onClick={() => setPersonFilter((p) => (p === "me" ? "all" : "me"))}
              >
                <UserRound className="mr-2 h-4 w-4" /> Só as minhas
              </Button>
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
              columns={logColumns(shared)}
              items={kanbanItems}
              getItemStatus={(item) => entries.find((e) => e.id === item.id)?.status ?? "backlog"}
              onStatusChange={(id, status) => {
                const entry = entries.find((e) => e.id === id);
                if (!entry) return;
                if (!canEdit(entry)) return denyEdit();
                switch (logMove(entry.status, status, canApprove, isSelfTest(entry))) {
                  case "none":
                    return;
                  case "block":
                    return impediments.startBlock({ ...entry, project_id: projectId });
                  case "resolve":
                    return impediments.startResolve(entry, openImpediments.get(entry.id) ?? null, status);
                  case "ask-qa":
                    return setSendingToTest({ id: entry.id, title: entry.title });
                  case "qa-only":
                    toast.error(QA_ONLY_MESSAGE);
                    return;
                  case "ask-minutes":
                    return setPendingComplete({ id: entry.id, title: entry.title });
                  // Aprovar não pede o tempo de novo: ele já foi informado ao enviar para teste.
                  case "approve":
                  case "change":
                    return changeStatus.mutate({ id, status });
                }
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
        testable={shared}
        canApprove={canApprove}
        onSubmit={(data) => {
          if (data.status === "testing" && dialogEntry?.status !== "testing") {
            setSendingToTest({ id: dialogEntry?.id ?? null, title: data.title, minutes: data.actual_minutes, draft: data });
            return;
          }
          upsertEntry.mutate({ id: dialogEntry?.id, ...data });
        }}
        people={shared ? personOptions : undefined}
        defaultAssignee={user?.id}
        readOnlyOwner={
          dialogEntry && !canEdit(dialogEntry) ? profileMap.get(dialogEntry.assignee_id ?? "") ?? "outra pessoa" : null
        }
        onDelete={dialogEntry && canEdit(dialogEntry) ? () => deleteEntry.mutate(dialogEntry.id) : undefined}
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
          dialogEntry && canEdit(dialogEntry) && impediments.canCreateDemand ? () => impediments.startDemand(dialogEntry) : undefined
        }
        onBlock={dialogEntry && canEdit(dialogEntry) ? () => impediments.startBlock({ ...dialogEntry, project_id: projectId }) : undefined}
        onResolve={
          dialogEntry && canEdit(dialogEntry)
            ? () => impediments.startResolve(dialogEntry, openImpediments.get(dialogEntry.id) ?? null)
            : undefined
        }
        onHandoff={
          dialogEntry && canEdit(dialogEntry) && isSelfTest(dialogEntry)
            ? () => {
                setSendingToTest({ id: dialogEntry.id, title: dialogEntry.title, handoff: true });
                setDialogEntry(undefined);
              }
            : undefined
        }
      />

      {impediments.dialogs}

      <SendToTestDialog
        task={sendingToTest}
        handoff={!!sendingToTest?.handoff}
        loading={upsertEntry.isPending || changeStatus.isPending}
        onClose={() => setSendingToTest(null)}
        onConfirm={(patch) => {
          if (!sendingToTest) return;
          const { id, draft } = sendingToTest;
          if (draft) upsertEntry.mutate({ id: id ?? undefined, ...draft, ...patch, actual_minutes: patch.actual_minutes ?? null, fromClock: patch.actual_minutes == null });
          else if (id) changeStatus.mutate({ id, ...patch }, { onSuccess: () => setSendingToTest(null) });
        }}
      />

      <CompleteTaskDialog
        open={!!pendingComplete}
        taskId={pendingComplete?.id}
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
