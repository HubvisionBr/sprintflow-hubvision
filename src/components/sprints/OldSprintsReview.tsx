import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Archive, CheckCircle2, Info, Pin, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CollapsibleSection } from "@/components/sprints/CollapsibleSection";
import { notifyError } from "@/lib/errors";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  SPRINT_QUERY_KEYS,
  monthsAgoLabel,
  reviewOldSprints,
  updateStaleSprintMonths,
  type OldSprintAction,
  type TeamSprint,
} from "@/lib/team-sprints";

const MONTH_OPTIONS = [2, 3, 4, 6, 12];
const date = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd/MM/yy") : d);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Counts = Map<string, { done: number; total: number }>;

/**
 * "Sprints antigas para revisar": sprints não encerradas com prazo vencido há mais de N meses.
 * Marca uma ou várias e decide: encerrar (recomendado), excluir (só sem tarefa concluída)
 * ou manter aberta.
 */
export function OldSprintsReview({
  sprints,
  counts,
  months,
  isAdmin,
  nameOf,
  onOpen,
}: {
  sprints: TeamSprint[];
  counts: Counts;
  months: number;
  isAdmin: boolean;
  nameOf: Map<string, string>;
  onOpen: (s: TeamSprint) => void;
}) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Exclude<OldSprintAction, "keep"> | null>(null);
  const [why, setWhy] = useState("");

  // Some da seleção o que saiu da lista (encerrada, excluída, mantida).
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(sprints.map((s) => s.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [sprints]);

  const picked = useMemo(() => sprints.filter((s) => selected.has(s.id)), [sprints, selected]);
  const pickedTotals = useMemo(() => {
    let open = 0;
    let done = 0;
    let withDone = 0;
    for (const s of picked) {
      const c = counts.get(s.id) ?? { done: 0, total: 0 };
      open += c.total - c.done;
      done += c.done;
      if (c.done > 0) withDone++;
    }
    return { open, done, withDone };
  }, [picked, counts]);

  const allChecked = sprints.length > 0 && selected.size === sprints.length;
  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(sprints.map((s) => s.id)));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refresh = () => {
    for (const key of [...SPRINT_QUERY_KEYS, ["team-sprints-progress"]]) queryClient.invalidateQueries({ queryKey: key });
  };

  const review = useMutation({
    mutationFn: ({ action, justification }: { action: OldSprintAction; justification?: string }) =>
      reviewOldSprints(action, [...selected], justification),
    onSuccess: (r) => {
      const n = plural(r.sprints, "sprint", "sprints");
      const back = r.to_backlog ? ` ${plural(r.to_backlog, "tarefa aberta voltou", "tarefas abertas voltaram")} para o backlog.` : "";
      if (r.action === "close") toast.success(`${n} ${r.sprints === 1 ? "encerrada" : "encerradas"}.${back}`);
      else if (r.action === "delete") toast.success(`${n} ${r.sprints === 1 ? "excluída" : "excluídas"}.${back}`);
      else toast.success(`${n} ${r.sprints === 1 ? "mantida" : "mantidas"}. Continua${r.sprints === 1 ? "" : "m"} na lista de prazo vencido.`);
      setSelected(new Set());
      setDialog(null);
      refresh();
    },
    onError: (e) => notifyError(e),
  });

  const changeMonths = useMutation({
    mutationFn: (m: number) => updateStaleSprintMonths(m),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-settings", "stale-months"] }),
    onError: (e) => notifyError(e),
  });

  const openDialog = (action: Exclude<OldSprintAction, "keep">) => {
    setWhy("");
    setDialog(action);
  };

  const monthsLabel = plural(months, "mês", "meses");

  return (
    <>
      <CollapsibleSection
        icon={Archive}
        title="Sprints antigas para revisar"
        subtitle={`Prazo acabou há mais de ${monthsLabel} e nunca foram encerradas. Decida o que fazer com cada uma.`}
        count={sprints.length}
        extra={
          isAdmin ? (
            <Select value={String(months)} onValueChange={(v) => changeMonths.mutate(Number(v))} disabled={changeMonths.isPending}>
              <SelectTrigger className="h-8 w-auto shrink-0 gap-1 text-xs" aria-label="A partir de quantos meses a sprint é antiga">
                <SelectValue>
                  <span className="sm:hidden">+{months} m</span>
                  <span className="hidden sm:inline">Mais de {monthsLabel}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {MONTH_OPTIONS.map((m) => (
                  <SelectItem key={m} value={String(m)} className="text-xs">
                    Mais de {plural(m, "mês", "meses")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        }
      >
        {sprints.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma sprint antiga esperando revisão.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
                <Checkbox checked={allChecked ? true : selected.size ? "indeterminate" : false} onCheckedChange={toggleAll} />
                {selected.size ? `${plural(selected.size, "selecionada", "selecionadas")}` : `Selecionar todas (${sprints.length})`}
              </Label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!selected.size || review.isPending} onClick={() => openDialog("close")}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Encerrar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  disabled={!selected.size || pickedTotals.withDone > 0 || review.isPending}
                  onClick={() => openDialog("delete")}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" /> Excluir
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!selected.size || review.isPending}
                  onClick={() => review.mutate({ action: "keep" })}
                >
                  <Pin className="mr-1.5 h-4 w-4" /> Manter
                </Button>
              </div>
            </div>

            {pickedTotals.withDone > 0 && (
              <p className="flex items-start gap-2 rounded-md border border-info/30 bg-info/5 px-3 py-2 text-xs text-info">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {pickedTotals.withDone === picked.length
                    ? "As sprints selecionadas têm tarefas concluídas"
                    : `${plural(pickedTotals.withDone, "das selecionadas tem", "das selecionadas têm")} tarefas concluídas`}
                  : excluir apagaria o histórico delas. Use <strong>Encerrar</strong>.
                </span>
              </p>
            )}

            <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
              {sprints.map((s) => {
                const c = counts.get(s.id) ?? { done: 0, total: 0 };
                const names = s.project_ids.map((id) => nameOf.get(id)).filter(Boolean) as string[];
                const checked = selected.has(s.id);
                const badge = (cls: string) => (
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-xs tabular-nums",
                      cls,
                      c.total === 0
                        ? "border-border bg-muted text-muted-foreground"
                        : c.done > 0
                          ? "border-success/30 bg-success/10 text-success"
                          : "border-warning/30 bg-warning/10 text-warning"
                    )}
                  >
                    {c.total === 0 ? "Sem tarefas" : `${c.done} de ${c.total} concluídas`}
                  </span>
                );
                return (
                  <li key={s.id} className={cn("flex items-start gap-3 px-3 py-2.5 text-sm transition-colors", checked && "bg-primary/5")}>
                    <Checkbox className="mt-0.5" checked={checked} onCheckedChange={() => toggle(s.id)} aria-label={`Selecionar ${s.title}`} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => onOpen(s)} className="block max-w-full truncate text-left font-medium hover:text-primary">
                        {s.title}
                      </button>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {date(s.start_date)} a {date(s.end_date)} · terminou {monthsAgoLabel(s.end_date)}
                        {names.length > 0 && (
                          <>
                            {" · "}
                            {names.slice(0, 2).join(", ")}
                            {names.length > 2 && ` +${names.length - 2}`}
                          </>
                        )}
                      </p>
                      {/* No celular o selo vai para baixo, para o nome não ser cortado. */}
                      {badge("mt-1.5 inline-flex sm:hidden")}
                    </div>
                    {badge("hidden sm:inline-flex")}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CollapsibleSection>

      <Dialog open={!!dialog} onOpenChange={(v) => !v && !review.isPending && setDialog(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dialog === "delete" ? (
                <Trash2 className="h-5 w-5 text-destructive" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-primary" />
              )}
              {dialog === "delete" ? "Excluir" : "Encerrar"} {plural(picked.length, "sprint antiga", "sprints antigas")}
            </DialogTitle>
            <DialogDescription>
              {dialog === "delete"
                ? "As sprints somem da plataforma. Nenhuma tarefa é apagada: "
                : "As tarefas concluídas ficam no histórico de cada sprint. "}
              {pickedTotals.open > 0
                ? `${plural(pickedTotals.open, "tarefa aberta volta", "tarefas abertas voltam")} para o backlog do projeto.`
                : "Não há tarefas abertas para mover."}
            </DialogDescription>
          </DialogHeader>

          <ul className="max-h-32 space-y-1 overflow-y-auto rounded-md border bg-muted/30 px-3 py-2 text-xs">
            {picked.map((s) => (
              <li key={s.id} className="truncate">
                <span className="font-medium">{s.title}</span>{" "}
                <span className="text-muted-foreground">
                  {date(s.start_date)} a {date(s.end_date)}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-2">
            <Label htmlFor="old-sprints-why">
              Motivo <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="old-sprints-why"
              rows={2}
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder={dialog === "delete" ? "Ex: Sprints criadas por engano, nunca usadas." : "Ex: Limpeza de sprints antigas esquecidas abertas."}
            />
            <p className="text-xs text-muted-foreground">Fica registrado em Movimentações.</p>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={review.isPending}>
              Cancelar
            </Button>
            <Button
              variant={dialog === "delete" ? "destructive" : "default"}
              disabled={why.trim().length < 10 || review.isPending}
              onClick={() => dialog && review.mutate({ action: dialog, justification: why })}
            >
              {review.isPending ? "Salvando..." : dialog === "delete" ? "Excluir sprints" : "Encerrar sprints"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
