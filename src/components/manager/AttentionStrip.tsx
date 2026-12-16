import { ArrowRight } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { cn } from "@/lib/utils";
import { filterBucket, type Bucket, type ManagerItem } from "@/lib/manager";
import { BUCKET_META } from "@/components/manager/status-meta";

const ALERTS: { bucket: Bucket; one: string; many: string }[] = [
  { bucket: "rejected", one: "atividade voltou do teste", many: "atividades voltaram do teste" },
  { bucket: "blocked", one: "atividade impedida", many: "atividades impedidas" },
];

/** O que pede ação do gestor. Sem nada parado, a faixa não aparece. */
export function AttentionStrip({ items, onOpen }: { items: ManagerItem[]; onOpen: (b: Bucket) => void }) {
  const alerts = ALERTS.map((a) => ({ ...a, list: filterBucket(items, a.bucket) })).filter((a) => a.list.length);
  if (!alerts.length) return null;

  return (
    <section aria-label="Precisa de atenção" className={cn("grid gap-3", alerts.length > 1 && "md:grid-cols-2")}>
      {alerts.map(({ bucket, one, many, list }) => {
        const Icon = BUCKET_META[bucket].icon;
        const projects = [...new Set(list.map((i) => i.project_name))];
        const people = [...new Map(list.filter((i) => i.assignee_id).map((i) => [i.assignee_id, i])).values()];
        return (
          <button
            key={bucket}
            type="button"
            onClick={() => onOpen(bucket)}
            style={{ animationDelay: "120ms" }}
            className={cn(
              "group flex min-w-0 items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-left",
              "transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-destructive/60 hover:shadow-md",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-fade-up motion-reduce:transform-none"
            )}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-destructive">
                {list.length} {list.length === 1 ? one : many}
              </span>
              <span className="block truncate text-sm text-muted-foreground">
                {projects.slice(0, 3).join(", ")}
                {projects.length > 3 && ` e mais ${projects.length - 3}`}
              </span>
            </span>
            <span className="hidden shrink-0 -space-x-2 sm:flex">
              {people.slice(0, 4).map((i) => (
                <UserAvatar
                  key={i.assignee_id}
                  profile={{ email: i.assignee_name, display_name: i.assignee_name, avatar_url: i.assignee_avatar_url }}
                  className="ring-2 ring-card"
                />
              ))}
            </span>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-destructive transition-transform group-hover:translate-x-1 motion-reduce:transform-none"
              aria-hidden
            />
          </button>
        );
      })}
    </section>
  );
}
