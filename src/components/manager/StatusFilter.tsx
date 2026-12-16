import { cn } from "@/lib/utils";
import { countBuckets, type Bucket, type ManagerItem } from "@/lib/manager";
import { CountUp } from "@/components/manager/CountUp";
import { BUCKET_META } from "@/components/manager/status-meta";

const MAIN: Bucket[] = ["backlog", "in_progress", "testing", "done"];
/** Só aparecem quando há alguma: assim a soma sempre fecha com o total, sem ocupar espaço à toa. */
const SIDE: Bucket[] = ["rejected", "blocked"];

/** Quantas há em cada situação. Clicar filtra a lista; clicar de novo mostra tudo. */
export function StatusFilter({
  items,
  selected,
  onSelect,
}: {
  items: ManagerItem[];
  selected: Bucket | "all";
  onSelect: (b: Bucket | "all") => void;
}) {
  const counts = countBuckets(items);
  const shown = [...MAIN, ...SIDE.filter((b) => counts[b] > 0 || selected === b)];

  return (
    <div role="group" aria-label="Situação" className={cn("grid gap-1 sm:flex", shown.length > 4 ? "grid-cols-3" : "grid-cols-4")}>
      {shown.map((b) => {
        const m = BUCKET_META[b];
        const on = selected === b;
        return (
          <button
            key={b}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? "all" : b)}
            className={cn(
              "min-w-0 rounded-md px-1 py-2 text-left transition-colors hover:bg-secondary/60 sm:flex-1 sm:px-3",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on && "bg-secondary hover:bg-secondary"
            )}
          >
            <span className={cn("block text-2xl font-bold leading-tight tabular-nums", !counts[b] && "text-muted-foreground/60")}>
              <CountUp value={counts[b]} />
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
              <span className={cn("hidden h-2 w-2 shrink-0 rounded-full sm:block", m.bar)} aria-hidden />
              <span className="truncate">{m.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
