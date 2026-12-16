import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { countBuckets, type Bucket, type ManagerItem } from "@/lib/manager";
import { CountUp } from "@/components/manager/CountUp";
import { StatusBar } from "@/components/manager/StatusBar";
import { BUCKET_META } from "@/components/manager/status-meta";

/** O caminho normal de uma atividade ganha card grande; o que saiu dele fica em botões menores. */
const MAIN: Bucket[] = ["backlog", "in_progress", "testing", "done"];
const SIDE: Bucket[] = ["rejected", "blocked"];

/** Onde está cada atividade. Os 6 números somam o total; clicar filtra a lista, clicar de novo mostra tudo. */
export function StatusCards({
  items,
  selected,
  onSelect,
}: {
  items: ManagerItem[];
  selected: Bucket | "all";
  onSelect: (b: Bucket | "all") => void;
}) {
  const counts = countBuckets(items);
  const extra = countBuckets(items.filter((i) => !i.planned));
  const toggle = (b: Bucket) => onSelect(selected === b ? "all" : b);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold">
          {items.length === 1 ? "Onde está a atividade" : `Onde estão as ${items.length} atividades`}
        </h2>
        <div className="flex flex-wrap gap-2">
          {SIDE.map((b) => {
            const m = BUCKET_META[b];
            const on = selected === b;
            return (
              <button
                key={b}
                type="button"
                aria-pressed={on}
                disabled={!counts[b] && !on}
                onClick={() => toggle(b)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors",
                  "enabled:hover:border-destructive/60 disabled:text-muted-foreground",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on && cn("ring-2", m.active)
                )}
              >
                <m.icon className={cn("h-3.5 w-3.5", counts[b] > 0 && m.text)} aria-hidden />
                {m.label} <span className="font-semibold tabular-nums">{counts[b]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <StatusBar counts={counts} selected={selected} className="mt-4" />

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {MAIN.map((b, i) => {
          const m = BUCKET_META[b];
          const on = selected === b;
          const empty = counts[b] === 0;
          return (
            <button
              key={b}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(b)}
              style={{ animationDelay: `${200 + i * 60}ms` }}
              className={cn(
                "group rounded-lg border bg-card p-4 text-left transition-[border-color,box-shadow,transform] duration-200 motion-safe:animate-fade-up",
                "hover:-translate-y-1 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none",
                on && cn("ring-4", m.active)
              )}
            >
              <span className="flex items-center gap-2.5 text-sm font-medium">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-110 motion-reduce:transform-none",
                    m.soft
                  )}
                >
                  <m.icon className="h-4 w-4" aria-hidden />
                </span>
                {m.label}
              </span>
              <span className="mt-3 flex items-baseline gap-2">
                <span className={cn("text-4xl font-bold leading-none tabular-nums", empty && "text-muted-foreground/60")}>
                  <CountUp value={counts[b]} />
                </span>
                {!empty && (
                  <span className="text-sm tabular-nums text-muted-foreground">{Math.round((counts[b] / items.length) * 100)}%</span>
                )}
              </span>
              <span className="mt-2 block min-h-4 text-xs text-muted-foreground">
                {extra[b] > 0 && `${extra[b]} ${extra[b] === 1 ? "não planejada" : "não planejadas"}`}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
