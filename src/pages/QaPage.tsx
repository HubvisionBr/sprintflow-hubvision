import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowDownUp, CheckCircle2, FlaskConical, Lock, RotateCcw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { PersonFilterSelect } from "@/components/PersonFilterSelect";
import { UserAvatar } from "@/components/UserAvatar";
import { QaBriefView } from "@/components/qa/QaBriefView";
import { qaAnswers, readQaBrief } from "@/lib/qa-brief";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useGoBack } from "@/hooks/useGoBack";
import { notifyError } from "@/lib/errors";
import { taskLink } from "@/lib/notifications";
import { withReturnTo } from "@/hooks/useReturnTo";
import type { PersonFilter } from "@/lib/person-filter";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import { difficultyLabels, priorityColors, priorityLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import {
  fetchQaTasks,
  filterQa,
  hasQaDetails,
  loadQaSort,
  qaApprove,
  qaColumns,
  qaMoveAction,
  qaReject,
  qaReopen,
  qaSortOptions,
  qaStartTest,
  qaStopTest,
  saveQaSort,
  sortQa,
  summarizeQa,
  waitingFor,
  type QaColumn,
  type QaMoveAction,
  type QaSort,
  type QaTask,
} from "@/lib/qa";

const APPROVED_DAYS = 30;

/**
 * Quadro Teste: aberto pelo card fixo "Teste" da tela Projetos. Mostra tudo que está em
 * Testando, de todos os projetos. O QA (ou Admin) arrasta os cartões entre as colunas; os outros só veem.
 */
export default function QaPage() {
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [projectId, setProjectId] = useState("all");
  const [person, setPerson] = useState<PersonFilter>("all");
  const [search, setSearch] = useState("");
  const [savedSort, setSavedSort] = useState<QaSort>(() => loadQaSort(user?.id));
  const [rejecting, setRejecting] = useState<{ t: QaTask; action: "reject" | "reopen" } | null>(null);
  const [reason, setReason] = useState("");

  const {
    data: tasks = [],
    isPending,
    isError,
  } = useQuery({ queryKey: ["qa-tasks"], queryFn: fetchQaTasks, meta: { silent: true }, retry: false, refetchOnMount: "always" });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["qa-tasks"] });
    queryClient.invalidateQueries({ queryKey: ["project-card-stats"] });
    queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
    queryClient.invalidateQueries({ queryKey: ["log-entries"] });
    queryClient.invalidateQueries({ queryKey: ["bugs"] });
    queryClient.invalidateQueries({ queryKey: ["team-week"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  type MoveVars = { t: QaTask; action: QaMoveAction; why?: string };

  // Move o cartão na hora; se o banco recusar, volta como estava.
  const patchFor = (t: QaTask, action: QaMoveAction): Partial<QaTask> => {
    const now = new Date().toISOString();
    switch (action) {
      case "start":
        return { qa_column: "testing", qa_state: "testing", qa_started_at: now };
      case "stop":
        return { qa_column: "waiting", qa_state: "waiting", qa_started_at: null, qa_tester_id: null, qa_tester_name: null };
      case "approve":
        return { qa_column: "approved", status: "done", qa_state: null, qa_approved_at: now };
      case "reject":
      case "reopen":
        return {
          qa_column: "rejected",
          status: "in_progress",
          qa_state: null,
          qa_approved_at: null,
          qa_approved_by: null,
          qa_approved_by_name: null,
          qa_reject_count: t.qa_reject_count + 1,
          qa_last_rejected_at: now,
        };
    }
  };

  const move = useMutation({
    mutationFn: ({ t, action, why }: MoveVars) => {
      switch (action) {
        case "start":
          return qaStartTest(t.id);
        case "stop":
          return qaStopTest(t.id);
        case "approve":
          return qaApprove(t.id);
        case "reject":
          return qaReject(t.id, why ?? "");
        case "reopen":
          return qaReopen(t.id, why ?? "");
      }
    },
    onMutate: async ({ t, action, why }) => {
      await queryClient.cancelQueries({ queryKey: ["qa-tasks"] });
      const previous = queryClient.getQueryData<QaTask[]>(["qa-tasks"]);
      const patch = {
        ...patchFor(t, action),
        ...(action === "reject" || action === "reopen" ? { qa_last_reject_reason: why?.trim() ?? null } : {}),
      };
      queryClient.setQueryData<QaTask[]>(["qa-tasks"], (old) =>
        old?.map((x) => (x.id === t.id ? { ...x, ...patch } : x))
      );
      return { previous };
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(["qa-tasks"], ctx.previous);
      notifyError(e);
    },
    onSuccess: (_d, { action }) => {
      if (action === "approve") {
        queryClient.invalidateQueries({ queryKey: ["done-today"] });
        toast.success("Atividade aprovada e concluída. O dev foi avisado.");
      } else if (action === "reject" || action === "reopen") {
        toast.success("Atividade reprovada. Voltou para Fazendo e o dev foi avisado.");
      }
    },
    onSettled: () => refresh(),
  });
  const busy = move.isPending;

  const [dragging, setDragging] = useState<QaTask | null>(null);
  const [overCol, setOverCol] = useState<QaColumn | null>(null);

  const dropOn = (t: QaTask, to: QaColumn) => {
    const action = qaMoveAction(t.qa_column, to);
    if (action === null) return;
    if (typeof action === "object") {
      toast.info(action.blocked);
      return;
    }
    if (action === "reject" || action === "reopen") {
      askReject(t, action);
      return;
    }
    move.mutate({ t, action });
  };

  const projectOptions = useMemo(
    () =>
      [...new Map(tasks.map((t) => [t.project_id, t.project_name])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1], "pt-BR")
      ),
    [tasks]
  );
  const personOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const t of tasks) if (t.assignee_id && !byId.has(t.assignee_id)) byId.set(t.assignee_id, t.assignee_name ?? "Sem nome");
    return [...byId.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [tasks]);

  const filtered = useMemo(() => {
    const since = Date.now() - APPROVED_DAYS * 86_400_000;
    return filterQa(tasks, { projectId, person, userId: user?.id, search }).filter(
      (t) => t.qa_column !== "approved" || !t.qa_approved_at || new Date(t.qa_approved_at).getTime() >= since
    );
  }, [tasks, projectId, person, user?.id, search]);
  const summary = summarizeQa(filtered);
  const hasFilters = projectId !== "all" || person !== "all" || search.trim() !== "";

  const openTask = async (t: QaTask) => {
    try {
      const link = await taskLink(t.id);
      if (link) navigate(withReturnTo(link, "/teste"));
      else notifyError(new Error("Essa tarefa não existe mais."));
    } catch (e) {
      notifyError(e, "Não foi possível abrir a tarefa.");
    }
  };

  const askReject = (t: QaTask, action: "reject" | "reopen" = "reject") => {
    setReason("");
    setRejecting({ t, action });
  };

  const cardMeta = (t: QaTask) => {
    switch (t.qa_column) {
      case "waiting":
        return `esperando há ${waitingFor(t.qa_entered_at)}`;
      case "testing":
        return `em teste${t.qa_tester_name ? ` com ${t.qa_tester_name}` : ""} há ${waitingFor(t.qa_started_at ?? t.qa_entered_at)}`;
      case "rejected":
        return t.qa_last_rejected_at
          ? `reprovada${t.qa_last_rejected_by_name ? ` por ${t.qa_last_rejected_by_name}` : ""} há ${waitingFor(t.qa_last_rejected_at)}`
          : "reprovada";
      case "approved":
        return `aprovada${t.qa_approved_by_name ? ` por ${t.qa_approved_by_name}` : ""} há ${waitingFor(t.qa_approved_at)}`;
    }
  };

  const renderCard = (t: QaTask) => (
    <div
      key={t.id}
      className={cn(
        "rounded-lg border border-border bg-card p-3 text-left shadow-sm transition-colors",
        t.can_open && "cursor-pointer hover:border-primary/50",
        t.can_act && "cursor-grab active:cursor-grabbing",
        dragging?.id === t.id && "opacity-40"
      )}
      draggable={t.can_act}
      onDragStart={
        t.can_act
          ? (e) => {
              setDragging(t);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", t.id);
            }
          : undefined
      }
      onDragEnd={
        t.can_act
          ? () => {
              setDragging(null);
              setOverCol(null);
            }
          : undefined
      }
      role={t.can_open ? "button" : undefined}
      tabIndex={t.can_open ? 0 : undefined}
      onClick={t.can_open ? () => openTask(t) : undefined}
      onKeyDown={
        t.can_open
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openTask(t);
              }
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="min-w-0 truncate">
          {t.code && <span className="font-mono font-medium text-foreground">{t.code}</span>}
          {t.code && " · "}
          {t.project_name}
        </span>
        {t.qa_reject_count > 0 && (
          <span className="shrink-0 rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 font-medium text-destructive">
            Reprovada {t.qa_reject_count}x
          </span>
        )}
      </div>
      <p className="mt-1.5 text-sm font-medium leading-snug">{t.title}</p>
      {t.qa_column !== "approved" && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <TopBadge task={t} className="text-[11px]" />
          <span className={cn("rounded px-1.5 py-0.5 font-medium", priorityColors[t.priority])} title="Importância">
            {priorityLabels[t.priority] ?? t.priority}
          </span>
          {t.difficulty_level && (
            <span className="rounded border border-border px-1.5 py-0.5" title="Dificuldade">
              {difficultyLabels[t.difficulty_level] ?? t.difficulty_level}
            </span>
          )}
          <PlanBadge task={t} createdBy={t.creator_name} className="text-[11px]" />
          {t.due_date && <span>prazo {format(parseISO(t.due_date), "dd/MM")}</span>}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <UserAvatar
          profile={{ email: t.assignee_name, display_name: t.assignee_name, avatar_url: t.assignee_avatar_url }}
          className="h-5 w-5 text-[9px]"
        />
        <span className="min-w-0 truncate">feito por {t.assignee_name ?? "ninguém"}</span>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{cardMeta(t)}</p>
      {t.qa_column === "rejected" && t.qa_last_reject_reason && (
        <p className="mt-2 rounded-md bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
          Motivo: {t.qa_last_reject_reason}
        </p>
      )}
      {t.qa_column !== "approved" && qaAnswers(readQaBrief(t.qa_brief)).length > 0 && (
        <details
          className="mt-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <summary className="cursor-pointer font-medium text-primary">Como testar</summary>
          <QaBriefView brief={readQaBrief(t.qa_brief)} className="mt-2" />
        </details>
      )}
      {!t.can_open && (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground" title="Você não participa deste projeto: só leitura">
          <Lock className="h-3 w-3" /> Só leitura
        </p>
      )}
      {t.can_act && t.qa_column === "testing" && (
        <div className="mt-3 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" disabled={busy} onClick={() => move.mutate({ t, action: "approve" })}>
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Aprovar
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => askReject(t)}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reprovar
          </Button>
        </div>
      )}
    </div>
  );

  // Estado visual da coluna durante o arrastar.
  const dropState = (key: QaColumn) => {
    if (!dragging || dragging.qa_column === key) return "none";
    const ok = typeof qaMoveAction(dragging.qa_column, key) === "string";
    if (overCol === key) return ok ? "over" : "denied";
    return ok ? "valid" : "invalid";
  };

  // Sem a migration da ordenação o banco não manda dificuldade nem prazo: essas ordens não aparecem.
  const sortOptions = qaSortOptions.filter((o) => !o.needsDetails || hasQaDetails(tasks));
  const sort = sortOptions.some((o) => o.value === savedSort) ? savedSort : "default";
  const changeSort = (v: QaSort) => {
    setSavedSort(v);
    saveQaSort(user?.id, v);
  };

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 px-4 pb-4 pt-2 sm:px-6 md:pt-4 lg:px-8">
        <PageHeader
          title={
            <span className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FlaskConical className="h-[18px] w-[18px]" aria-hidden />
              </span>
              Teste
            </span>
          }
          description="Tudo que está em Testando, de todos os projetos. O QA testa, aprova ou reprova."
          onBack={goBack}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          <div className="relative min-w-0 sm:w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar atividade, código ou pessoa"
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
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="sm:w-[220px]" aria-label="Projeto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os projetos</SelectItem>
              {projectOptions.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <PersonFilterSelect value={person} onChange={setPerson} members={personOptions} hideNone className="sm:w-[220px]" />
          <Select value={sort} onValueChange={(v) => changeSort(v as QaSort)}>
            <SelectTrigger className="gap-2 sm:w-[220px]" aria-label="Ordenar atividades">
              <ArrowDownUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-h-0 flex-1 pb-14">
          {isPending ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Carregando...</div>
          ) : isError ? (
            <div className="flex h-full items-center justify-center rounded-xl border-2 border-dashed p-6 text-center text-sm text-muted-foreground">
              Não foi possível carregar o quadro de teste. Recarregue a página.
            </div>
          ) : (
            <div className="flex h-full min-h-0 gap-4 overflow-x-auto pb-2 snap-x snap-mandatory md:snap-none">
              {qaColumns.map((col) => {
                const list = sortQa(filtered.filter((t) => t.qa_column === col.key), sort);
                return (
                  <div
                    key={col.key}
                    onDragOver={(e) => {
                      if (!dragging) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = typeof qaMoveAction(dragging.qa_column, col.key) === "string" ? "move" : "none";
                      if (overCol !== col.key) setOverCol(col.key);
                    }}
                    onDragLeave={(e) => {
                      if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                      if (overCol === col.key) setOverCol(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const t = dragging;
                      setDragging(null);
                      setOverCol(null);
                      if (t) dropOn(t, col.key);
                    }}
                    className={cn(
                      "flex h-full min-h-0 w-[85vw] max-w-[22rem] shrink-0 snap-start flex-col rounded-xl border bg-muted/40 transition-colors md:w-80 lg:w-auto lg:min-w-0 lg:max-w-none lg:flex-1",
                      dropState(col.key) === "valid" && "border-primary/40 bg-primary/5",
                      dropState(col.key) === "over" && "border-primary/60 bg-primary/10 ring-2 ring-primary/30",
                      dropState(col.key) === "invalid" && "border-border opacity-60",
                      dropState(col.key) === "denied" && "border-destructive/50 cursor-not-allowed",
                      dropState(col.key) === "none" && "border-border"
                    )}
                  >
                    <div className="rounded-t-xl border-b border-border p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className={cn("h-2.5 w-2.5 shrink-0 rounded-full", col.colorClass)} />
                          <h3 className="truncate text-sm font-semibold">{col.label}</h3>
                        </div>
                        <span className="shrink-0 rounded-full border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {summary[col.key]}
                        </span>
                      </div>
                      {col.key === "approved" && (
                        <p className="mt-1 text-[11px] text-muted-foreground">Últimos {APPROVED_DAYS} dias</p>
                      )}
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto p-3">
                      <div className="flex flex-col gap-2.5">
                        {list.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-xs text-muted-foreground">
                            {hasFilters
                              ? "Nenhuma atividade com esses filtros"
                              : col.key === "waiting"
                                ? "Nada esperando teste"
                                : col.key === "testing"
                                  ? "Nada em teste agora"
                                  : col.key === "rejected"
                                    ? "Nenhuma reprovada"
                                    : "Nenhuma aprovada ainda"}
                          </p>
                        ) : (
                          list.map(renderCard)
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!rejecting} onOpenChange={(v) => !v && setRejecting(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Reprovar atividade</DialogTitle>
            <DialogDescription>
              "{rejecting?.t.title}" volta para Fazendo com {rejecting?.t.assignee_name ?? "o responsável"}. O dev vê o motivo
              no aviso e no card.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="qa-reject-reason">Motivo da reprovação</Label>
            <Textarea
              id="qa-reject-reason"
              autoFocus
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="O que não funcionou? Passos para reproduzir ajudam o dev."
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={!reason.trim()}
              onClick={() => {
                if (!rejecting) return;
                move.mutate({ t: rejecting.t, action: rejecting.action, why: reason });
                setRejecting(null);
                setReason("");
              }}
            >
              Reprovar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
