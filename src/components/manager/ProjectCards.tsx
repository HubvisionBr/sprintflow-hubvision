import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/team-week";
import { BUCKETS, byProject, type Bucket, type ManagerItem } from "@/lib/manager";
import { StatusBar } from "@/components/manager/StatusBar";
import { BUCKET_META } from "@/components/manager/status-meta";

/** Um bloco por projeto com os mesmos 6 números; cada número abre a lista já filtrada. */
export function ProjectCards({
  items,
  onOpen,
}: {
  items: ManagerItem[];
  onOpen: (projectId: string, bucket: Bucket | "all") => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {byProject(items).map((p, i) => {
        const extra = p.total - p.planned;
        return (
          <section
            key={p.id}
            aria-label={p.name}
            style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
            className="rounded-lg border p-4 transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-md motion-safe:animate-fade-up"
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpen(p.id, "all")}
                className="min-w-0 truncate rounded text-left text-base font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {p.name}
              </button>
              <span className="shrink-0 text-xl font-bold leading-none tabular-nums">{p.percent}%</span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {p.counts.done} de {p.total} concluídas · {p.planned} {p.planned === 1 ? "planejada" : "planejadas"}, {extra} {extra === 1 ? "não planejada" : "não planejadas"}
              {p.minutes > 0 && ` · ${formatMinutes(p.minutes)} informadas`}
            </p>
            <StatusBar counts={p.counts} className="mt-3 h-2" />
            <div className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-3">
              {BUCKETS.map((b) => {
                const m = BUCKET_META[b];
                const n = p.counts[b];
                return (
                  <button
                    key={b}
                    type="button"
                    disabled={!n}
                    onClick={() => onOpen(p.id, b)}
                    aria-label={`${m.label} em ${p.name}: ${n}`}
                    className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors enabled:hover:bg-secondary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <m.icon className={cn("h-3.5 w-3.5 shrink-0", n ? m.text : "text-muted-foreground")} aria-hidden />
                    <span className="text-sm font-semibold tabular-nums">{n}</span>
                    <span className="truncate text-muted-foreground">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
