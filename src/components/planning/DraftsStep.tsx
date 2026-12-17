import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCheck, ChevronDown, ClipboardList, FolderKanban, FolderOutput, Inbox, MessagesSquare, Plus, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { BacklogPickerDialog } from "@/components/planning/BacklogPickerDialog";
import { BulkBar } from "@/components/planning/BulkBar";
import { DeskRow, type SimilarAction } from "@/components/planning/DeskRow";
import { LoadPanel, type PersonFilter } from "@/components/planning/LoadPanel";
import type { LoadInfo } from "@/components/planning/desk-pickers";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  applyDraftBatches,
  availableMinutes,
  computeLoads,
  deleteDrafts,
  draftIssues,
  fetchOpenTasks,
  ignoreSimilar,
  isIncluded,
  linkExistingTask,
  loadTone,
  restoreDrafts,
  sendDraftsToInbox,
  type PlanningDraft,
} from "@/lib/planning";
import { isPendingAi } from "@/lib/planning-ai";
import { applyPatches, batchUpdates, changeSummary, groupDrafts, planDraftChange, type DraftChange, type DeskGroup } from "@/lib/review-desk";
import { findSimilar, type SimilarMatch } from "@/lib/similar";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import { ManagerRequestsStrip } from "@/components/planning/ManagerRequestsStrip";
import type { PlanningData } from "@/components/planning/planning-context";

// Os avisos da mesa sobem para o topo: embaixo fica a barra das selecionadas.
const DESK_TOAST = { position: "top-center" as const };

type ChangeVars = { drafts: PlanningDraft[]; change: DraftChange; quiet?: boolean };

/**
 * Etapa "Atividades" — a mesa de revisão: tudo o que a IA sugeriu e o que foi criado ou puxado,
 * agrupado por projeto na ordem da pauta. Seleciona várias e distribui de uma vez (responsável,
 * projeto, tempo, prioridade), edita na própria linha e vê a carga de cada pessoa ao lado.
 */
export function DraftsStep({ data, onEdit, onNew }: { data: PlanningData; onEdit: (d: PlanningDraft) => void; onNew: () => void }) {
  const queryClient = useQueryClient();
  const draftsKey = useMemo(() => ["planning-drafts", data.planning.id], [data.planning.id]);
  const [search, setSearch] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [onlyAi, setOnlyAi] = useState(false);
  const [person, setPerson] = useState<PersonFilter>(null);
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<PlanningDraft[] | null>(null);

  const own = useMemo(() => data.drafts.filter((d) => d.kind !== "carryover"), [data.drafts]);

  // ---------- carga de cada pessoa (conta também as pendências da semana anterior) ----------
  const adjustments = useMemo(() => new Map(data.adjustments.map((a) => [a.user_id, a.available_minutes])), [data.adjustments]);
  const byName = useCallback(
    (a: { userId: string }, b: { userId: string }) =>
      profileLabel(data.profileIndex.get(a.userId)).localeCompare(profileLabel(data.profileIndex.get(b.userId)), "pt-BR"),
    [data.profileIndex]
  );
  const loads = useMemo(
    () => computeLoads(data.drafts.filter(isIncluded), data.capacities, data.planning, adjustments).sort(byName),
    [data.drafts, data.capacities, data.planning, adjustments, byName]
  );
  const idle = useMemo(() => {
    const busy = new Set(loads.map((l) => l.userId));
    const ids = data.people.filter((p) => !busy.has(p.id)).map((p) => p.id);
    return computeLoads([], data.capacities, data.planning, adjustments, ids).sort(byName);
  }, [loads, data.people, data.capacities, data.planning, adjustments, byName]);
  const loadOf = useCallback(
    (userId: string): LoadInfo => {
      const l = loads.find((x) => x.userId === userId);
      if (l) return l;
      const { minutes: available } = availableMinutes(userId, data.capacities, data.planning, adjustments);
      return { minutes: 0, available, tone: loadTone(0, available) };
    },
    [loads, data.capacities, data.planning, adjustments]
  );
  const unassigned = own.filter((d) => isIncluded(d) && !d.assignee_id).length;

  // ---------- parecidas: tarefas abertas (backlog ou sprint aberta) e outras atividades ----------
  const { data: openTasks = [] } = useQuery({
    queryKey: ["planning-open-tasks"],
    queryFn: fetchOpenTasks,
    staleTime: 60_000,
    meta: { silent: true },
    retry: false,
  });
  const similar = useMemo(() => findSimilar(own, openTasks), [own, openTasks]);
  const similarCount = similar.size;
  const resolveSimilar = useMutation({
    mutationFn: async ({ draft, match, action }: { draft: PlanningDraft; match: SimilarMatch; action: Exclude<SimilarAction, "delete"> }) => {
      if (action === "other") {
        await ignoreSimilar(draft, match.type === "task" ? match.task.id : match.draft.id);
        return null;
      }
      if (match.type !== "task") return null;
      return linkExistingTask(draft, match.task);
    },
    onSuccess: (r, { match }) => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      if (r === "linked" && match.type === "task")
        toast.success(`Agora é ${match.task.key ?? "a tarefa"} "${match.task.title}", puxada do backlog.`, DESK_TOAST);
      if (r === "removed") toast.success("A tarefa já estava neste planning: a repetida saiu.", DESK_TOAST);
    },
    onError: (e) => notifyError(e),
  });
  const onSimilar = (d: PlanningDraft, action: SimilarAction) => {
    const match = similar.get(d.id);
    if (!match) return;
    if (action === "delete") remove.mutate([d]);
    else resolveSimilar.mutate({ draft: d, match, action });
  };

  // ---------- lista filtrada e agrupada ----------
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return own.filter(
      (d) =>
        (!q || d.title.toLowerCase().includes(q) || (d.ai_evidence ?? "").toLowerCase().includes(q)) &&
        (!onlyPending || draftIssues(d, undefined, data.participants).length > 0) &&
        (!onlyAi || d.source === "ai") &&
        (person == null || (person === "none" ? !d.assignee_id : d.assignee_id === person))
    );
  }, [own, search, onlyPending, onlyAi, person, data.participants]);
  const groups = useMemo(() => groupDrafts(visible, data.planning.agenda ?? [], data.projectName, data.participants), [visible, data.planning.agenda, data.projectName, data.participants]);
  const order = useMemo(() => groups.flatMap((g) => (collapsed.has(g.key) ? [] : g.drafts.map((d) => d.id))), [groups, collapsed]);

  // Seleção só do que ainda existe.
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(own.map((d) => d.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [own]);
  const selectedDrafts = useMemo(() => own.filter((d) => selected.has(d.id)), [own, selected]);
  const clear = useCallback(() => {
    setSelected(new Set());
    setAnchor(null);
  }, []);
  useEffect(() => {
    if (!selected.size) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog],[data-radix-popper-content-wrapper]")) clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size, clear]);

  const selectOne = (id: string, checked: boolean, shift: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      // Shift + clique marca (ou desmarca) tudo entre a última e esta.
      const a = anchor ? order.indexOf(anchor) : -1;
      const b = order.indexOf(id);
      const ids = shift && a >= 0 && b >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
      for (const x of ids) {
        if (checked) next.add(x);
        else next.delete(x);
      }
      return next;
    });
    setAnchor(id);
  };
  const selectGroup = (g: DeskGroup<PlanningDraft>, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const d of g.drafts) {
        if (checked) next.add(d.id);
        else next.delete(d.id);
      }
      return next;
    });

  // ---------- mudanças (a tela muda na hora; o banco confirma depois) ----------
  const change = useMutation({
    mutationFn: async ({ drafts, change: c }: ChangeVars) => {
      const plan = planDraftChange(drafts, c);
      await applyDraftBatches(batchUpdates(plan.updates));
      return plan;
    },
    onMutate: async ({ drafts, change: c }) => {
      await queryClient.cancelQueries({ queryKey: draftsKey });
      const prev = queryClient.getQueryData<PlanningDraft[]>(draftsKey);
      if (prev) queryClient.setQueryData(draftsKey, applyPatches(prev, planDraftChange(drafts, c).updates));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(draftsKey, ctx.prev);
      notifyError(e);
    },
    onSuccess: (plan, { drafts, quiet }) => {
      // Mudança numa linha só não precisa de aviso: a própria linha já mostra.
      if (!quiet || plan.skippedFixed) toast.success(changeSummary(plan.updates.length, plan.skippedFixed), DESK_TOAST);
      if (drafts.length > 1 && plan.updates.length === 0 && !plan.skippedFixed) toast.message("Nada mudou: as selecionadas já estavam assim.", DESK_TOAST);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planning-drafts"] }),
  });
  const remove = useMutation({
    mutationFn: (drafts: PlanningDraft[]) => deleteDrafts(drafts.map((d) => d.id)),
    onSuccess: (_r, drafts) => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      const fromBacklog = drafts.filter((d) => d.kind !== "new").length;
      toast.success(
        drafts.length === 1
          ? fromBacklog
            ? "Tarefa tirada do planning. Ela continua no backlog."
            : "Atividade excluída."
          : `${drafts.length} atividades excluídas${fromBacklog ? ` (${fromBacklog} do backlog só saíram do planning)` : ""}.`,
        {
          ...DESK_TOAST,
          duration: 8_000,
          // Clique errado na lixeira tem volta.
          action: {
            label: "Desfazer",
            onClick: () =>
              restoreDrafts(drafts)
                .then(() => {
                  queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
                  toast.success(drafts.length === 1 ? "Atividade de volta." : "Atividades de volta.", DESK_TOAST);
                })
                .catch((e) => notifyError(e, "Não deu para desfazer.")),
          },
        }
      );
      setConfirmDelete(null);
    },
    onError: (e) => notifyError(e),
  });

  // Sem projeto: vão para o Backlog sem projeto (saem do planning e não travam o Finalizar).
  const toInbox = useMutation({
    mutationFn: (drafts: PlanningDraft[]) => sendDraftsToInbox(drafts.filter((d) => d.kind === "new").map((d) => d.id)),
    onSuccess: (n) => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["inbox-items"] });
      toast.success(
        `${n} ${n === 1 ? "atividade foi" : "atividades foram"} para o Backlog sem projeto. De lá, dá para mandar para um projeto ou puxar de volta.`,
        { ...DESK_TOAST, duration: 8_000 }
      );
    },
    onError: (e) => notifyError(e),
  });

  const aiPending = data.drafts.filter(isPendingAi);
  const aiCount = own.filter((d) => d.source === "ai").length;
  const pendingCount = own.filter((d) => draftIssues(d, undefined, data.participants).length > 0).length;
  const totalMinutes = own.reduce((s, d) => s + (isIncluded(d) ? d.estimated_minutes ?? 0 : 0), 0);
  const filtering = !!search.trim() || onlyPending || onlyAi || person != null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onNew}>
          <Plus className="mr-1.5 h-4 w-4" /> Nova atividade
        </Button>
        <Button variant="outline" onClick={() => setBacklogOpen(true)}>
          <Inbox className="mr-1.5 h-4 w-4" /> Puxar do backlog
        </Button>
        {own.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {own.length} {own.length === 1 ? "atividade" : "atividades"} · {totalMinutes ? formatMinutes(totalMinutes) : "0h"}
          </span>
        )}
        <div className="ml-auto flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {aiCount > 0 && (
            <Label className="flex cursor-pointer items-center gap-2 text-xs font-normal text-muted-foreground">
              <Switch checked={onlyAi} onCheckedChange={setOnlyAi} />
              Só da IA ({aiCount})
            </Label>
          )}
          {pendingCount > 0 && (
            <Label className="flex cursor-pointer items-center gap-2 text-xs font-normal text-muted-foreground">
              <Switch checked={onlyPending} onCheckedChange={setOnlyPending} />
              Só a definir ({pendingCount})
            </Label>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Buscar atividade" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <ManagerRequestsStrip data={data} />

      {aiPending.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <p className="min-w-[14rem] flex-1">
            <strong>{aiPending.length}</strong> {aiPending.length === 1 ? "sugestão da IA está" : "sugestões da IA estão"} a revisar. Mudar
            responsável, projeto ou tempo já conta como revisada; confirme ou exclua o resto antes de finalizar.
          </p>
          <Button size="sm" variant="outline" onClick={() => change.mutate({ drafts: aiPending, change: { confirm: true } })} disabled={change.isPending}>
            <CheckCheck className="mr-1.5 h-4 w-4" /> Confirmar todas
          </Button>
        </div>
      )}

      {similarCount > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/5 px-4 py-2 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong>{similarCount}</strong> {similarCount === 1 ? "atividade parece" : "atividades parecem"} algo que já existe. Veja a linha amarela de
            cada uma: use a tarefa que já existe, exclua a repetida ou marque “É outra”.
          </span>
        </p>
      )}

      {own.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <ClipboardList className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhuma atividade ainda</p>
            <p className="mt-1 text-sm text-muted-foreground">
              As sugestões da IA aparecem aqui quando a reunião é transcrita. Também dá para criar atividades ou puxar do backlog.
            </p>
          </div>
        </Card>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
          {/* Fica parado ao lado enquanto a lista rola (no celular, vem antes da lista e fechado). */}
          <div className="lg:sticky lg:top-20 lg:order-2">
            <LoadPanel data={data} loads={loads} idle={idle} unassigned={unassigned} filter={person} onFilter={setPerson} />
          </div>

          <div className={cn("min-w-0 space-y-3 lg:order-1", selected.size > 0 && "pb-20")}>
            {groups.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                Nenhuma atividade com esse filtro.{" "}
                {filtering && (
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => {
                      setSearch("");
                      setOnlyAi(false);
                      setOnlyPending(false);
                      setPerson(null);
                    }}
                  >
                    Limpar filtros
                  </button>
                )}
              </Card>
            ) : (
              groups.map((g) => {
                const inGroup = g.drafts.filter((d) => selected.has(d.id)).length;
                const isCollapsed = collapsed.has(g.key);
                return (
                  <Card key={g.key} className={cn("overflow-hidden", g.projectId == null && "border-warning/40")}>
                    <div className={cn("flex items-center gap-3 border-b px-3 py-2.5", g.projectId == null ? "bg-warning/5" : "bg-muted/30")}>
                      <Checkbox
                        checked={inGroup === 0 ? false : inGroup === g.drafts.length ? true : "indeterminate"}
                        onCheckedChange={() => selectGroup(g, inGroup < g.drafts.length)}
                        aria-label={`Selecionar todas de ${g.name}`}
                      />
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums",
                          g.projectId == null ? "bg-warning/15 text-warning" : "bg-primary/10 text-primary"
                        )}
                        aria-hidden
                      >
                        {g.position ?? (g.projectId == null ? <MessagesSquare className="h-3.5 w-3.5" /> : <FolderKanban className="h-3.5 w-3.5" />)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsed((prev) => {
                            const next = new Set(prev);
                            if (next.has(g.key)) next.delete(g.key);
                            else next.add(g.key);
                            return next;
                          })
                        }
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
                        aria-expanded={!isCollapsed}
                      >
                        <span className="truncate font-semibold">{g.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {g.drafts.length} {g.drafts.length === 1 ? "atividade" : "atividades"} · {g.minutes ? formatMinutes(g.minutes) : "0h"}
                          {g.withoutEstimate > 0 && ` · ${g.withoutEstimate} sem tempo`}
                        </span>
                        {g.pending > 0 && (
                          <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                            {g.pending} a resolver
                          </span>
                        )}
                        {g.projectId == null && <span className="text-[11px] text-warning">Escolha o projeto de cada uma (ou selecione e use Projeto)</span>}
                        {g.projectId != null && g.position == null && <span className="text-[11px] text-muted-foreground">fora da pauta</span>}
                        <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform", isCollapsed && "-rotate-90")} />
                      </button>
                      {g.projectId == null && g.drafts.some((d) => d.kind === "new") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 shrink-0 bg-card text-xs"
                          onClick={() => toInbox.mutate(g.drafts)}
                          disabled={toInbox.isPending}
                          title="Tira do planning e guarda no Backlog sem projeto"
                        >
                          <FolderOutput className="mr-1 h-3.5 w-3.5" /> Mandar para o Backlog sem projeto
                        </Button>
                      )}
                    </div>
                    {!isCollapsed && (
                      <div className="divide-y">
                        {g.drafts.map((d) => (
                          <DeskRow
                            key={d.id}
                            draft={d}
                            data={data}
                            selected={selected.has(d.id)}
                            loadOf={loadOf}
                            onSelect={(checked, shift) => selectOne(d.id, checked, shift)}
                            onChange={(c) => change.mutate({ drafts: [d], change: c, quiet: true })}
                            onEdit={() => onEdit(d)}
                            onDelete={() => remove.mutate([d])}
                            similar={similar.get(d.id) ?? null}
                            similarBusy={resolveSimilar.isPending || remove.isPending}
                            onSimilar={(a) => onSimilar(d, a)}
                          />
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })
            )}
            {own.length > 1 && groups.length > 0 && (
              <p className="px-1 text-[11px] text-muted-foreground">
                Dica: marque várias (Shift + clique marca um intervalo) e use a barra de baixo para mudar todas de uma vez.
              </p>
            )}
          </div>
        </div>
      )}

      {selectedDrafts.length > 0 && (
        <BulkBar
          data={data}
          selected={selectedDrafts}
          loadOf={loadOf}
          busy={change.isPending || remove.isPending}
          onChange={(c) => change.mutate({ drafts: selectedDrafts, change: c })}
          onDelete={() => setConfirmDelete(selectedDrafts)}
          onClear={clear}
        />
      )}

      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {confirmDelete?.length} {confirmDelete?.length === 1 ? "atividade" : "atividades"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              As atividades novas somem do planning. Tarefas puxadas do backlog só saem do planning e continuam no backlog.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (confirmDelete) remove.mutate(confirmDelete, { onSuccess: clear });
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BacklogPickerDialog data={data} open={backlogOpen} onOpenChange={setBacklogOpen} />
    </div>
  );
}
