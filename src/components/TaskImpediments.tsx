import { ArrowRight, Ban, CheckCircle2, ClipboardList, Unlock, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProfileMap } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import { statusBadgeColors, statusLabels } from "@/lib/task-constants";
import {
  blockedForLabel,
  impedimentCategoryLabel,
  type Impediment,
  type LinkedTask,
} from "@/lib/impediments";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Quanto tempo a tarefa ficou impedida: "3 dias", "5 h", "menos de 1 h". */
function durationLabel(from: string, to: string) {
  const hours = (new Date(to).getTime() - new Date(from).getTime()) / 3_600_000;
  if (hours < 1) return "menos de 1 h";
  if (hours < 24) return `${Math.round(hours)} h`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

/** Linha clicável que leva a outra tarefa (demanda ou tarefa impedida). */
function TaskLink({
  icon: Icon,
  prefix,
  task,
  person,
  onOpen,
}: {
  icon: typeof ClipboardList;
  prefix: string;
  task: LinkedTask;
  person?: string | null;
  onOpen?: (id: string) => void;
}) {
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-primary" />
      <span className="shrink-0 text-xs text-muted-foreground">{prefix}</span>
      <span className={cn("min-w-0 flex-1 truncate font-medium", task.status === "done" && "line-through opacity-70")}>
        {task.title}
      </span>
      {person && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{person}</span>}
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", statusBadgeColors[task.status])}>
        {statusLabels[task.status] ?? task.status}
      </span>
      {onOpen && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
    </>
  );
  const className =
    "mt-2 flex w-full min-w-0 items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-left text-sm";
  return onOpen ? (
    <button
      type="button"
      onClick={() => onOpen(task.id)}
      className={cn(className, "transition-colors hover:bg-primary/10")}
      title="Abrir"
    >
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

/**
 * Seção "Impedimentos" do detalhe da tarefa: o impedimento aberto (com o botão de resolver
 * e a demanda, se houver) e o histórico dos que já foram resolvidos.
 */
export function TaskImpediments({
  history,
  status,
  canEdit,
  onBlock,
  onResolve,
  demandTasks,
  canCreateDemand,
  onCreateDemand,
  onOpenTask,
}: {
  history: Impediment[];
  status: string;
  canEdit: boolean;
  onBlock: () => void;
  onResolve: (open: Impediment | null) => void;
  demandTasks?: Map<string, LinkedTask>;
  canCreateDemand?: boolean;
  onCreateDemand?: () => void;
  onOpenTask?: (id: string) => void;
}) {
  const profileMap = useProfileMap();
  const name = (id: string | null) => (id ? profileMap.get(id)?.split("@")[0] ?? "Alguém" : "Sistema");
  const open = history.find((i) => !i.resolved_at) ?? null;
  const resolved = history.filter((i) => i.resolved_at);
  const blocked = status === "blocked";
  const demandOf = (imp: Impediment) => (imp.demand_task_id ? demandTasks?.get(imp.demand_task_id) ?? null : null);

  if (!blocked && history.length === 0) {
    if (!canEdit || status === "done") return null;
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full border-dashed text-destructive hover:text-destructive"
        onClick={onBlock}
      >
        <Ban className="mr-2 h-4 w-4" /> Sinalizar impedimento
      </Button>
    );
  }

  const openDemand = open ? demandOf(open) : null;

  return (
    <section
      className={cn(
        "rounded-xl border p-4",
        blocked ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30"
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Ban className={cn("h-4 w-4", blocked ? "text-destructive" : "text-muted-foreground")} />
          Impedimentos
        </h4>
        {canEdit &&
          (blocked ? (
            <Button type="button" size="sm" onClick={() => onResolve(open)}>
              <Unlock className="mr-2 h-4 w-4" /> Resolver impedimento
            </Button>
          ) : status !== "done" ? (
            <Button type="button" size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={onBlock}>
              <Ban className="mr-2 h-4 w-4" /> Sinalizar impedimento
            </Button>
          ) : null)}
      </header>

      {open && (
        <div className="mb-3 rounded-lg border border-destructive/30 bg-background p-3 text-sm">
          <div className="text-xs font-medium text-destructive">
            {impedimentCategoryLabel(open.category)} · {blockedForLabel(open.created_at)}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words">{open.justification}</p>
          {open.blocking_user_id && (
            <p className="mt-1.5 text-xs font-medium text-destructive">Depende de {name(open.blocking_user_id)}</p>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">
            Sinalizado por {name(open.created_by)} em {fmt(open.created_at)}
          </p>
          {openDemand ? (
            <TaskLink
              icon={ClipboardList}
              prefix="Demanda"
              task={openDemand}
              person={openDemand.assignee_id ? name(openDemand.assignee_id) : null}
              onOpen={onOpenTask}
            />
          ) : open.demand_task_id ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Unlink className="h-3.5 w-3.5" /> A demanda deste impedimento foi excluída.
            </p>
          ) : (
            canEdit &&
            canCreateDemand &&
            onCreateDemand && (
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onCreateDemand}>
                <ClipboardList className="mr-2 h-4 w-4" /> Criar demanda para resolver
              </Button>
            )
          )}
        </div>
      )}

      {resolved.length > 0 && (
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-muted-foreground">Resolvidos</p>
          {resolved.map((i) => {
            const demand = demandOf(i);
            return (
              <div key={i.id} className="rounded-lg border border-border bg-background p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{impedimentCategoryLabel(i.category)}</span>
                  <span>· parada por {durationLabel(i.created_at, i.resolved_at!)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words">{i.justification}</p>
                {i.resolution_note && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-success">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-pre-wrap break-words">{i.resolution_note}</span>
                  </p>
                )}
                {demand && (
                  <TaskLink
                    icon={ClipboardList}
                    prefix="Demanda"
                    task={demand}
                    person={demand.assignee_id ? name(demand.assignee_id) : null}
                    onOpen={onOpenTask}
                  />
                )}
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {name(i.created_by)} sinalizou em {fmt(i.created_at)} · {name(i.resolved_by)} resolveu em{" "}
                  {fmt(i.resolved_at!)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** No detalhe de uma demanda: as tarefas que ela destrava (ou já destravou). */
export function DemandUnblocks({
  rows,
  onOpenTask,
}: {
  rows: { impediment: Impediment; task: LinkedTask | null }[];
  onOpenTask?: (id: string) => void;
}) {
  return (
    <section className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <Unlock className="h-4 w-4 text-primary" />
        Esta demanda destrava
      </h4>
      <p className="mt-1 text-xs text-muted-foreground">
        Ao concluir esta tarefa, o impedimento abaixo é resolvido sozinho e a tarefa volta a andar.
      </p>
      {rows.map(({ impediment, task }) =>
        task ? (
          <div key={impediment.id}>
            <TaskLink icon={Ban} prefix={impediment.resolved_at ? "Destravou" : "Impedida"} task={task} onOpen={onOpenTask} />
            <p className="mt-1 px-1 text-xs text-muted-foreground">
              {impedimentCategoryLabel(impediment.category)}: {impediment.justification}
            </p>
          </div>
        ) : null
      )}
    </section>
  );
}
