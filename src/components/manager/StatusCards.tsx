import { cn } from "@/lib/utils";
import { BUCKETS, countBuckets, type Bucket, type ManagerItem } from "@/lib/manager";
import { CountUp } from "@/components/manager/CountUp";
import { BUCKET_META } from "@/components/manager/status-meta";

/** Um card por situação. Os 6 números somam o total; clicar filtra a lista, clicar de novo mostra tudo. */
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

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">
        {items.length === 1 ? "Onde está a atividade" : `Onde estão as ${items.length} atividades`}
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {BUCKETS.map((b, i) => {
          const m = BUCKET_META[b];
          const on = selected === b;
          const n = counts[b];
          const alert = n > 0 && (b === "rejected" || b === "blocked");
          return (
            <button
              key={b}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(on ? "all" : b)}
              style={{ animationDelay: `${150 + i * 50}ms` }}
              className={cn(
                "rounded-lg border bg-card p-4 text-left shadow-sm transition-[border-color,box-shadow] duration-200 hover:shadow-md motion-safe:animate-fade-up",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                alert && "border-destructive/40",
                on && cn("ring-4", m.active)
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <m.icon className={cn("h-4 w-4 shrink-0", n ? m.text : "text-muted-foreground")} aria-hidden />
                <span className="truncate">{m.label}</span>
              </span>
              <span
                className={cn(
                  "mt-2 block text-4xl font-bold leading-none tabular-nums",
                  !n && "text-muted-foreground/50",
                  alert && "text-destructive"
                )}
              >
                <CountUp value={n} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
