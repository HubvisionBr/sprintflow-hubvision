import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { BugBadge } from "@/lib/task-constants";
import { cn, formatRelativeTime } from "@/lib/utils";
import { taskKey } from "@/lib/task-key";
import { formatMinutes } from "@/lib/team-week";
import { bucketOf, type ManagerItem } from "@/lib/manager";
import { BUCKET_META } from "@/components/manager/status-meta";

const PAGE = 25;

/** Selo do que não estava no planning, com o motivo ao passar o mouse. */
export function UnplannedBadge({ item }: { item: Pick<ManagerItem, "planned" | "origin"> }) {
  if (item.planned) return null;
  return (
    <span
      title={item.origin === "late" ? "Entrou na sprint depois do planning" : "Feita no período da sprint, mas fora do planning"}
      className="inline-flex shrink-0 items-center rounded-full border border-dashed border-primary/50 bg-primary/5 px-2 py-0.5 text-xs font-medium text-primary"
    >
      Não planejada
    </span>
  );
}

/** A lista começa curta; quem usa passa uma `key` por filtro para voltar ao começo e entrar em sequência. */
export function ManagerTaskList({ items, onOpen }: { items: ManagerItem[]; onOpen: (i: ManagerItem) => void }) {
  const [limit, setLimit] = useState(PAGE);

  return (
    <>
      <ul className="divide-y">
        {items.slice(0, limit).map((i, n) => {
          const m = BUCKET_META[bucketOf(i)];
          const code = taskKey(i.task_prefix, i.task_number);
          return (
            <li key={i.id} className="motion-safe:animate-fade-up" style={{ animationDelay: `${Math.min(n % PAGE, 12) * 25}ms` }}>
              <button
                type="button"
                onClick={() => onOpen(i)}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50 focus-visible:bg-secondary/50 focus-visible:outline-none sm:px-5"
              >
                <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-110 motion-reduce:transform-none", m.soft)} title={m.one}>
                  <m.icon className="h-4 w-4" aria-label={m.one} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                    <span className="line-clamp-2 min-w-0 text-sm font-medium sm:line-clamp-1">{i.title}</span>
                    {(!i.planned || i.kind === "bug" || i.carried) && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <BugBadge kind={i.kind} compact />
                        <UnplannedBadge item={i} />
                        {i.carried && (
                          <span className="rounded-full border bg-secondary px-2 py-0.5 text-xs text-muted-foreground">Passou para frente</span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {code && <span className="font-mono">{code} · </span>}
                    {i.project_name} · {m.one.toLowerCase()} · {formatRelativeTime(i.completed_at ?? i.status_changed_at)}
                  </span>
                </span>
                <span className="hidden w-16 shrink-0 text-right text-sm tabular-nums text-muted-foreground sm:block">
                  {i.actual_minutes ? formatMinutes(i.actual_minutes) : ""}
                </span>
                {i.assignee_id ? (
                  <UserAvatar
                    profile={{ email: i.assignee_name, display_name: i.assignee_name, avatar_url: i.assignee_avatar_url }}
                    className="shrink-0"
                  />
                ) : (
                  <span
                    className="h-7 w-7 shrink-0 rounded-full border border-dashed border-muted-foreground/40"
                    title="Sem responsável"
                    aria-label="Sem responsável"
                    role="img"
                  />
                )}
                <ChevronRight
                  className="hidden h-4 w-4 shrink-0 text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
                  aria-hidden
                />
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > limit && (
        <div className="border-t p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit((n) => n + PAGE * 2)}>
            Mostrar mais ({items.length - limit})
          </Button>
        </div>
      )}
    </>
  );
}
