import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PersonFilterSelect } from "@/components/PersonFilterSelect";
import type { PersonFilter } from "@/lib/person-filter";
import { isRetiredAccount } from "@/lib/accounts";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Ban,
  Bug,
  CheckCircle2,
  CircleDot,
  Lock,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { ReportBugDialog } from "@/components/bugs/ReportBugDialog";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";
import { SendToTestDialog, type TestPatch } from "@/components/qa/SendToTestDialog";
import { isSelfTest, sentToTestMessage, waitsForQa } from "@/lib/qa";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useGoBack } from "@/hooks/useGoBack";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useClockById } from "@/hooks/useLiveClocks";
import { QA_ONLY_MESSAGE, useIsQa } from "@/hooks/useIsQa";
import { useProfileMap } from "@/hooks/useProfiles";
import { useImpedimentActions } from "@/hooks/useImpedimentActions";
import { notifyError } from "@/lib/errors";
import {
  bugColumns,
  bugKey,
  bugPerson,
  bugStatusNames,
  fetchBugs,
  filterBugs,
  type BugPeriod,
  type BugRow,
} from "@/lib/bugs";
import {
  blockedForLabel,
  fetchOpenImpedimentsByItems,
  impedimentReasonLabel,
} from "@/lib/impediments";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { formatMinutes } from "@/lib/team-week";

const donePeriods: { value: BugPeriod; label: string }[] = [
  { value: "7", label: "Concluídos: últimos 7 dias" },
  { value: "30", label: "Concluídos: últimos 30 dias" },
  { value: "90", label: "Concluídos: últimos 90 dias" },
  { value: "all", label: "Concluídos: todos" },
];

const DEFAULT_PERIOD: BugPeriod = "30";

const PAGE = 15;

/**
 * Quadro de Bugs: aberto pelo card fixo "Bugs" da tela Projetos. Junta os bugs de todos os
 * projetos nas mesmas colunas de um projeto. Cada bug continua no projeto onde o erro aconteceu;
 * só quem é desse projeto (ou Admin) move ou abre o cartão.
 */
export default function BugsPage() {
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard");
  const queryClient = useQueryClient();
  const profileMap = useProfileMap();
  const [reporting, setReporting] = useState(false);
  const [projectId, setProjectId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<PersonFilter>("all");
  const { user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const clocks = useClockById();
  const { data: isQa } = useIsQa();
  const [donePeriod, setDonePeriod] = useState<BugPeriod>(DEFAULT_PERIOD);
  const [doneLimit, setDoneLimit] = useState(PAGE);
  const [pendingComplete, setPendingComplete] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [sendingToTest, setSendingToTest] = useState<{ id: string; title: string } | null>(null);

  const {
    data: bugs = [],
    isPending,
    isError,
  } = useQuery({
    queryKey: ["bugs"],
    queryFn: fetchBugs,
    meta: { silent: true },
    retry: false,
  });

  const blockedIds = useMemo(
    () =>
      bugs
        .filter((b) => b.status === "blocked")
        .map((b) => b.id)
        .sort(),
    [bugs],
  );
  const { data: openImpediments = new Map() } = useQuery({
    queryKey: ["impediments-open", "bugs", blockedIds],
    queryFn: () => fetchOpenImpedimentsByItems(blockedIds),
    enabled: blockedIds.length > 0,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["bugs"] });
    queryClient.invalidateQueries({ queryKey: ["team-week"] });
    queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
  };

  // Membros do projeto do bug que está sendo impedido: quem pode ser marcado como "de quem depende".
  const [membersOf, setMembersOf] = useState<string | null>(null);
  const { data: members = [] } = useQuery({
    queryKey: ["project_members", membersOf],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_members")
        .select(
          "user_id, profiles!project_members_user_id_profiles_fkey(id, email)",
        )
        .eq("project_id", membersOf!);
      if (error) throw error;
      return (data ?? [])
        .filter((m) => m.profiles?.id)
        .map((m) => ({
          id: m.profiles!.id,
          label:
            profileMap.get(m.profiles!.id) ?? m.profiles!.email ?? "Sem nome",
        }));
    },
    enabled: !!membersOf,
  });

  const impediments = useImpedimentActions({
    statusNames: bugStatusNames,
    members,
    onChanged: refresh,
  });

  const changeStatus = useMutation({
    mutationFn: async ({
      id,
      ...patch
    }: { id: string } & ({ status: string; actual_minutes?: number } | TestPatch)) => {
      const { error } = await supabase
        .from("roadmap_items")
        .update(patch)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["done-today"] });
      queryClient.invalidateQueries({ queryKey: ["qa-tasks"] });
    },
    onError: (err) => notifyError(err),
  });

  const projectOptions = useMemo(
    () =>
      [
        ...new Map(bugs.map((b) => [b.project_id, b.project_name])).entries(),
      ].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
    [bugs],
  );
  const personOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const b of bugs) {
      if (!b.assignee_id || byId.has(b.assignee_id) || isRetiredAccount(b.assignee_email)) continue;
      byId.set(b.assignee_id, bugPerson(b.assignee_email, b.assignee_display_name));
    }
    return [...byId.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [bugs]);
  const filtered = useMemo(
    () =>
      filterBugs(bugs, {
        status: "all",
        projectId,
        period: donePeriod,
        search,
        person,
        userId: user?.id,
      }),
    [bugs, projectId, donePeriod, search, person, user?.id],
  );
  const doneAll = filtered
    .filter((b) => b.status === "done")
    .sort((a, b) =>
      (b.completed_at ?? b.created_at).localeCompare(
        a.completed_at ?? a.created_at,
      ),
    );
  const doneShown = new Set(doneAll.slice(0, doneLimit).map((b) => b.id));
  const visible = filtered.filter(
    (b) => b.status !== "done" || doneShown.has(b.id),
  );
  const byId = useMemo(() => new Map(bugs.map((b) => [b.id, b])), [bugs]);

  const openBug = (b: BugRow) =>
    navigate(`/roadmap?project=${b.project_id}&task=${b.id}`);

  const items: KanbanItem[] = visible.map((b) => {
    const who = b.assignee_id
      ? bugPerson(b.assignee_email, b.assignee_display_name)
      : "A definir";
    const imp = b.status === "blocked" ? openImpediments.get(b.id) : null;
    return {
      id: b.id,
      title: b.title,
      clock: b.status === "in_progress" ? clocks.get(b.id) : undefined,
      keyLabel: bugKey(b),
      selfTest: isSelfTest(b),
      tag: {
        label: b.project_name,
        className:
          "bg-muted text-muted-foreground border border-border font-medium",
      },
      subtitle: who,
      badge: {
        label: priorityLabels[b.priority] ?? b.priority,
        className: priorityColors[b.priority],
      },
      impediment: imp
        ? {
            since: blockedForLabel(imp.created_at),
            reason: impedimentReasonLabel(imp, profileMap),
            justification: imp.justification,
          }
        : null,
      meta:
        b.status === "done" || !b.can_open ? (
          <>
            {b.status === "done" && (
              <span>
                {b.completed_at
                  ? `Corrigido em ${format(new Date(b.completed_at), "dd MMM", { locale: ptBR })}`
                  : "Corrigido"}
                {b.actual_minutes
                  ? ` · ${formatMinutes(b.actual_minutes)}`
                  : ""}
              </span>
            )}
            {!b.can_open && (
              <span
                className="ml-auto inline-flex items-center gap-1"
                title="Você não participa deste projeto: só leitura"
              >
                <Lock className="h-3 w-3" /> Só leitura
              </span>
            )}
          </>
        ) : undefined,
      userId: b.reporter_id ?? "",
      onClick: b.can_open ? () => openBug(b) : undefined,
    };
  });

  const openCount = filtered.filter((b) => b.status !== "done").length;
  const blockedCount = filtered.filter((b) => b.status === "blocked").length;
  const hasFilters =
    projectId !== "all" ||
    search.trim() !== "" ||
    donePeriod !== DEFAULT_PERIOD;
  const clearFilters = () => {
    setProjectId("all");
    setSearch("");
    setDonePeriod(DEFAULT_PERIOD);
    setDoneLimit(PAGE);
  };

  const columnCount = (key: string) =>
    key === "done"
      ? doneAll.length
      : filtered.filter((b) => b.status === key).length;

  return (
    <AppLayout fullHeight>
      <div className="flex h-full min-h-0 flex-col gap-4 px-4 pb-4 pt-2 sm:px-6 md:pt-4 lg:px-8">
        <PageHeader
          title={
            <span className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                <Bug className="h-[18px] w-[18px]" aria-hidden />
              </span>
              Bugs
            </span>
          }
          description="Bugs de todos os projetos. Cada um fica no projeto onde o erro aconteceu."
          onBack={goBack}
          actions={
            <Button onClick={() => setReporting(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Registrar bug
            </Button>
          }
        />

        {/* Sem nenhum bug, os filtros não servem para nada: só o aviso com o botão aparece. */}
        {(isPending || isError || bugs.length > 0) && (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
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
              <Select
                value={donePeriod}
                onValueChange={(v) => {
                  setDonePeriod(v as BugPeriod);
                  setDoneLimit(PAGE);
                }}
              >
                <SelectTrigger
                  className="sm:w-[240px]"
                  aria-label="Período dos concluídos"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {donePeriods.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <PersonFilterSelect
                value={person}
                onChange={(v) => {
                  setPerson(v);
                  setDoneLimit(PAGE);
                }}
                members={personOptions}
                className="sm:w-[220px]"
              />
              <div className="relative min-w-0 sm:w-[260px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar bug, código ou pessoa"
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
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="self-start sm:self-auto"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
            {!isPending && !isError && bugs.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"
                aria-live="polite"
              >
                <span
                  className={
                    openCount > 0
                      ? "inline-flex items-center gap-1.5 font-medium text-destructive"
                      : "inline-flex items-center gap-1.5"
                  }
                >
                  <CircleDot className="h-4 w-4" /> {openCount}{" "}
                  {openCount === 1 ? "aberto" : "abertos"}
                </span>
                {blockedCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-destructive">
                    <Ban className="h-4 w-4" /> {blockedCount}{" "}
                    {blockedCount === 1 ? "impedido" : "impedidos"}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success" />{" "}
                  {doneAll.length}{" "}
                  {doneAll.length === 1 ? "concluído" : "concluídos"}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Espaço embaixo para o botão flutuante "Semana do time" não cobrir os cartões. */}
        <div className="min-h-0 flex-1 pb-14">
          {isPending ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Carregando...
            </div>
          ) : isError ? (
            <div className="flex h-full items-center justify-center rounded-xl border-2 border-dashed p-6 text-center text-sm text-muted-foreground">
              Não foi possível carregar os bugs. Recarregue a página.
            </div>
          ) : bugs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                <Bug className="h-6 w-6" aria-hidden />
              </span>
              <p className="mt-3 font-medium">Nenhum bug registrado ainda</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Achou ou corrigiu um erro em algum projeto? Registre aqui para o
                time acompanhar.
              </p>
              <Button className="mt-4" onClick={() => setReporting(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Registrar bug
              </Button>
            </div>
          ) : (
            <KanbanBoard
              emptyLabel={
                hasFilters ? "Nenhum bug com esses filtros" : "Nenhum bug aqui"
              }
              columns={bugColumns}
              items={items}
              getItemStatus={(item) => byId.get(item.id)?.status ?? "backlog"}
              canDrop={(item, colKey) => {
                const b = byId.get(item.id);
                if (!b?.can_open) return false;
                if (colKey === "done" && waitsForQa(b, !!isAdmin, !!isQa)) return false;
                return true;
              }}
              onDropDenied={(item, colKey) => {
                const b = byId.get(item.id);
                if (b?.can_open && colKey === "done" && waitsForQa(b, !!isAdmin, !!isQa)) {
                  toast.error(QA_ONLY_MESSAGE);
                  return;
                }
                toast.error(
                  "Só quem participa do projeto desse bug pode mover o cartão.",
                );
              }}
              onStatusChange={(id, status) => {
                const b = byId.get(id);
                if (!b) return;
                const ref = {
                  id: b.id,
                  title: b.title,
                  project_id: b.project_id,
                };
                // Entrar em Impedida pede o motivo (e quem está impedindo); sair dela resolve.
                if (status === "blocked") {
                  setMembersOf(b.project_id);
                  impediments.startBlock(ref);
                  return;
                }
                if (b.status === "blocked") {
                  impediments.startResolve(
                    ref,
                    openImpediments.get(b.id) ?? null,
                    status,
                  );
                  return;
                }
                if (status === "done" && waitsForQa(b, !!isAdmin, !!isQa)) {
                  toast.error(QA_ONLY_MESSAGE);
                  return;
                }
                if (status === "done") {
                  setPendingComplete({ id: b.id, title: b.title });
                  return;
                }
                // Testando pede as respostas para o QA e os minutos gastos.
                if (status === "testing") {
                  setSendingToTest({ id: b.id, title: b.title });
                  return;
                }
                changeStatus.mutate({ id, status });
              }}
              getColumnCount={columnCount}
              renderColumnFooter={(key) => {
                if (key !== "done" || doneAll.length === 0) return null;
                const shown = Math.min(doneLimit, doneAll.length);
                return (
                  <div className="text-center text-xs text-muted-foreground">
                    <div className="mb-2">
                      Mostrando {shown} de {doneAll.length}
                    </div>
                    {shown < doneAll.length && (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => setDoneLimit((n) => n + PAGE)}
                      >
                        Carregar mais
                      </Button>
                    )}
                  </div>
                );
              }}
            />
          )}
        </div>
      </div>

      {impediments.dialogs}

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
            { onSuccess: () => setPendingComplete(null) },
          );
        }}
      />

      <SendToTestDialog
        task={sendingToTest}
        loading={changeStatus.isPending}
        onClose={() => setSendingToTest(null)}
        onConfirm={(patch) =>
          sendingToTest &&
          changeStatus.mutate(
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

      <ReportBugDialog
        open={reporting}
        onOpenChange={setReporting}
        defaultProjectId={projectId === "all" ? null : projectId}
      />
    </AppLayout>
  );
}
