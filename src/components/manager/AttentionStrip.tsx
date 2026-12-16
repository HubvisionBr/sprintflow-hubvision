import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { countBuckets, type Bucket, type ManagerItem } from "@/lib/manager";
import { BUCKET_META } from "@/components/manager/status-meta";

const ALERTS: { bucket: Bucket; one: string; many: string }[] = [
  { bucket: "rejected", one: "atividade voltou do teste", many: "atividades voltaram do teste" },
  { bucket: "blocked", one: "atividade impedida", many: "atividades impedidas" },
];

/** O que pede ação do gestor, uma linha por motivo. Sem nada parado, não aparece. */
export function AttentionStrip({ items, onOpen }: { items: ManagerItem[]; onOpen: (b: Bucket) => void }) {
  const counts = countBuckets(items);
  const alerts = ALERTS.filter((a) => counts[a.bucket] > 0);
  if (!alerts.length) return null;

  return (
    <section aria-label="Precisa de atenção" className={cn("grid gap-3", alerts.length > 1 && "md:grid-cols-2")}>
      {alerts.map(({ bucket, one, many }) => {
        const Icon = BUCKET_META[bucket].icon;
        return (
          <button
            key={bucket}
            type="button"
            onClick={() => onOpen(bucket)}
            style={{ animationDelay: "200ms" }}
            className={cn(
              "group flex min-w-0 items-center gap-3 rounded-lg bg-destructive/10 px-5 py-3 text-left font-medium text-destructive sm:px-6",
              "transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-fade-up"
            )}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              {counts[bucket]} {counts[bucket] === 1 ? one : many}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-sm">
              Ver
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
            </span>
          </button>
        );
      })}
    </section>
  );
}
