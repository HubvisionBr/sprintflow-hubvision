import { useState } from "react";
import { Ban, ClipboardList, Hourglass, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import { ClockBadge, ClockStoppedBadge } from "@/components/TaskClockHint";
import { planOf, type PlanTask } from "@/lib/plan-origin";
import { BugBadge } from "@/lib/task-constants";
import { HalfBar, PartialDoneBadge } from "@/components/qa/PartialDoneBadge";
import { SelfTestBadge } from "@/components/qa/SelfTestBadge";

export interface KanbanItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; className?: string };
  tag?: { label: string; className?: string };
  /** Atividade do tipo Bug: mostra o selo vermelho "Bug". */
  bug?: boolean;
  /** Em Testando com a própria pessoa (sem QA): selo "Teste próprio". */
  selfTest?: boolean;
  /** Selo da origem: planejada ou não. */
  plan?: PlanTask;
  /** "Urgente": selo e borda em destaque. */
  top?: boolean;
  /** Quando presente, exibe um cadeado indicando dependência não concluída. */
  blockedBy?: string;
  /** Chave legível da tarefa (ex.: PC-12). */
  keyLabel?: string | null;
  /** Dias sem trocar de status (tarefa parada em Fazendo/Testando). */
  staleDays?: number | null;
  /** Em Fazendo sem o relógio contar (pausado, fim do dia ou volta do Teste). */
  clockStopped?: boolean;
  /** Tempo pelo relógio, em Fazendo. Só vem para quem pode ver: a própria pessoa, Admin e gestor. */
  clock?: { running_since: string | null; minutes: number };
  /** Tarefa impedida: há quanto tempo ("Impedida há 2 dias"), motivo e justificativa. */
  impediment?: {
    since: string;
    reason: string;
    justification: string;
    /** Demanda criada para resolver: rótulo e ação de abrir o detalhe dela. */
    demand?: { label: string; done: boolean; onOpen: () => void } | null;
  } | null;
  meta?: React.ReactNode;
  userId: string;
  actions?: React.ReactNode;
  onClick?: () => void;
}


export type KanbanColumn = {
  key: string;
  label: string;
  colorClass?: string;
};

interface KanbanBoardProps {
  columns: KanbanColumn[];
  items: KanbanItem[];
  getItemStatus: (item: KanbanItem) => string;
  onStatusChange: (id: string, status: string) => void;
  currentUserId?: string;
  /** Total count per column (overrides length of visible items). */
  getColumnCount?: (colKey: string) => number;
  /** Optional controls rendered inside column header (below title row). */
  renderColumnHeaderExtra?: (colKey: string) => React.ReactNode;
  /** Optional footer rendered below the scroll area of a column (e.g. Load more). */
  renderColumnFooter?: (colKey: string) => React.ReactNode;
  /** Optional gate: return false to block a drop for this item into this column. */
  canDrop?: (item: KanbanItem, colKey: string) => boolean;
  /** Optional message shown when canDrop returns false. */
  onDropDenied?: (item: KanbanItem, colKey: string) => void;
  /** Texto leve mostrado numa coluna sem cartões (ex.: "Nenhum bug aqui"). */
  emptyLabel?: string;
}

export function KanbanBoard({
  columns,
  items,
  getItemStatus,
  onStatusChange,
  getColumnCount,
  renderColumnHeaderExtra,
  renderColumnFooter,
  canDrop,
  onDropDenied,
  emptyLabel,
}: KanbanBoardProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  return (
    <div className="flex h-full min-h-0 gap-4 overflow-x-auto pb-2 snap-x snap-mandatory md:snap-none">
      {columns.map((col) => {
        const colItems = items.filter((item) => getItemStatus(item) === col.key);
        const totalCount = getColumnCount ? getColumnCount(col.key) : colItems.length;
        const headerExtra = renderColumnHeaderExtra?.(col.key);
        const footer = renderColumnFooter?.(col.key);
        return (
          <div
            key={col.key}
            onDragOver={(e) => {
              if (!draggingId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dragOverCol !== col.key) setDragOverCol(col.key);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              if (dragOverCol === col.key) setDragOverCol(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain") || draggingId;
              setDraggingId(null);
              setDragOverCol(null);
              if (!id) return;
              const dragged = items.find((it) => it.id === id);
              if (!dragged) return;
              if (getItemStatus(dragged) === col.key) return;
              if (canDrop && !canDrop(dragged, col.key)) {
                onDropDenied?.(dragged, col.key);
                return;
              }
              onStatusChange(id, col.key);
            }}
            className={cn(
              "flex h-full min-h-0 w-[85vw] max-w-[22rem] shrink-0 snap-start flex-col rounded-xl border bg-muted/40 md:w-80 lg:w-auto lg:min-w-[12.5rem] lg:max-w-none lg:flex-1 transition-colors",
              dragOverCol === col.key
                ? "border-primary/60 bg-primary/5 ring-2 ring-primary/30"
                : "border-border"
            )}
          >
            {/* Sticky column header */}
            <div className="rounded-t-xl border-b border-border p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={cn(
                      "h-2.5 w-2.5 rounded-full shrink-0",
                      col.colorClass ?? "bg-muted-foreground"
                    )}
                  />
                  <h3 className="font-semibold text-sm text-foreground truncate">{col.label}</h3>
                </div>
                <span className="shrink-0 text-xs font-medium text-muted-foreground bg-background px-2 py-0.5 rounded-full border">
                  {totalCount}
                </span>
              </div>
              {headerExtra && <div className="mt-2">{headerExtra}</div>}
            </div>

            {/* Scrollable body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3">
              <div className="flex flex-col gap-2.5">
                {emptyLabel && colItems.length === 0 && (
                  <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-xs text-muted-foreground">
                    {emptyLabel}
                  </p>
                )}
                {colItems.map((item) => {
                  const partial = col.key === "testing";
                  return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggingId(item.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", item.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverCol(null);
                    }}
                    onClick={item.onClick}
                    className={cn(
                      // min-w-0 e overflow-wrap: nada passa da borda do cartão, nem em coluna estreita.
                      "group relative min-w-0 rounded-lg border bg-card p-3 transition-colors cursor-grab active:cursor-grabbing [overflow-wrap:anywhere]",
                      item.onClick && "hover:border-primary",
                      // Tarefa parada "desbota" (como o Card Aging do Trello) até alguém mexer.
                      item.staleDays && "border-dashed bg-card/70 [&_p]:text-muted-foreground",
                      item.impediment && "border-destructive/40 bg-destructive/5",
                      item.top && "border-destructive/60 shadow-sm",
                      partial && "overflow-hidden pb-4",
                      draggingId === item.id && "opacity-40"
                    )}
                  >
                    <div className="pr-7">
                      {(partial || item.top || (item.plan && (planOf(item.plan) || item.plan.manager_ask)) || item.bug || item.selfTest || item.tag || item.blockedBy || item.keyLabel || item.staleDays || item.clock || item.clockStopped || item.impediment) && (
                        <div className="mb-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
                          {item.keyLabel && (
                            <span className="shrink-0 font-mono text-[11px] font-medium text-muted-foreground">
                              {item.keyLabel}
                            </span>
                          )}
                          {item.top && <TopBadge task={{ status: col.key, is_top: true }} />}
                          {partial && <PartialDoneBadge variant="compact" />}
                          {item.bug && <BugBadge kind="bug" />}
                          {item.selfTest && <SelfTestBadge />}
                          {item.plan && <PlanBadge task={item.plan} />}
                          {item.tag && (
                            <span
                              title={item.tag.label}
                              className={cn(
                                "inline-block max-w-full truncate px-1.5 py-0.5 text-xs font-semibold rounded",
                                item.tag.className
                              )}
                            >
                              {item.tag.label}
                            </span>
                          )}
                          {item.blockedBy && (
                            <span
                              title={`Bloqueada por: ${item.blockedBy}`}
                              aria-label={`Bloqueada por: ${item.blockedBy}`}
                              className="inline-flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-warning/15 text-warning border border-warning/30"
                            >
                              <Lock className="h-3 w-3 shrink-0" />
                              <span className="truncate">Aguarda: {item.blockedBy}</span>
                            </span>
                          )}
                          {item.impediment && (
                            <span
                              title={`${item.impediment.reason}: ${item.impediment.justification}`}
                              className="inline-flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-destructive/15 text-destructive border border-destructive/30"
                            >
                              <Ban className="h-3 w-3 shrink-0" />
                              <span className="truncate">{item.impediment.since}</span>
                            </span>
                          )}
                          {item.clock ? (
                            <ClockBadge running={!!item.clock.running_since} minutes={item.clock.minutes} />
                          ) : (
                            item.clockStopped && <ClockStoppedBadge />
                          )}
                          {item.staleDays && (
                            <span
                              title={`Sem trocar de status há ${item.staleDays} dias`}
                              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-muted text-muted-foreground border border-border"
                            >
                              <Hourglass className="h-3 w-3" />
                              Parada há {item.staleDays}d
                            </span>
                          )}
                        </div>
                      )}

                      <p
                        className="text-sm font-medium leading-snug break-words line-clamp-3"
                        title={item.title}
                      >
                        {item.title}
                      </p>
                      {item.impediment && (
                        <p
                          className="mt-1 line-clamp-2 text-xs text-destructive/90"
                          title={item.impediment.justification}
                        >
                          {item.impediment.reason}: {item.impediment.justification}
                        </p>
                      )}
                      {item.impediment?.demand && (
                        <button
                          type="button"
                          draggable={false}
                          onClick={(e) => {
                            e.stopPropagation();
                            item.impediment?.demand?.onOpen();
                          }}
                          title="Abrir a demanda"
                          className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                        >
                          <ClipboardList className="h-3 w-3 shrink-0" />
                          <span className={cn("truncate", item.impediment.demand.done && "line-through")}>
                            {item.impediment.demand.label}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p
                        className="text-xs text-muted-foreground truncate flex-1 min-w-0"
                        title={item.subtitle}
                      >
                        {item.subtitle}
                      </p>
                      {item.badge && (
                        <span
                          className={cn(
                            "shrink-0 px-2 py-0.5 text-xs rounded-full whitespace-nowrap",
                            item.badge.className
                          )}
                        >
                          {item.badge.label}
                        </span>
                      )}
                    </div>

                    {item.meta && (
                      <div className="mt-2 pt-2 border-t border-border flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {item.meta}
                      </div>
                    )}

                    {item.actions && (
                      <div
                        className="absolute top-1.5 right-1.5 flex items-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.actions}
                      </div>
                    )}
                    {partial && <HalfBar className="absolute inset-x-0 bottom-0 h-0.5" />}
                  </div>
                  );
                })}
              </div>
              {footer && <div className="mt-3">{footer}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
