import { Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { BUCKETS, countBuckets, type Bucket, type ManagerItem } from "@/lib/manager";
import { CountUp } from "@/components/manager/CountUp";
import { BUCKET_META } from "@/components/manager/status-meta";

/** O total em destaque e um card por situação, que somados dão o total. Clicar filtra a lista; o total mostra tudo. */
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
      <h2 className="mb-3 text-lg font-semibold">Atividades por situação</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <button
          type="button"
          aria-pressed={selected === "all"}
          onClick={() => onSelect("all")}
          className={cn(
            "col-span-full rounded-lg bg-primary p-4 text-left text-primary-foreground shadow-sm transition-shadow duration-200 hover:shadow-md motion-safe:animate-fade-up xl:col-span-1",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          )}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4 shrink-0" aria-hidden />
            Total
          </span>
          <span className="mt-2 block text-4xl font-bold leading-none tabular-nums">
            <CountUp value={items.length} />
          </span>
        </button>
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
