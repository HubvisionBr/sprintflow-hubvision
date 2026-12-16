import { cn } from "@/lib/utils";
import type { Bucket, BucketCounts } from "@/lib/manager";
import { BUCKET_META } from "@/components/manager/status-meta";

/** Do que está pronto para o que nem começou. */
const ORDER: Bucket[] = ["done", "testing", "in_progress", "rejected", "blocked", "backlog"];

/** Uma barra só com a fatia de cada situação. Só ilustra: os números clicáveis ficam ao lado. */
export function StatusBar({
  counts,
  selected = "all",
  className,
}: {
  counts: BucketCounts;
  selected?: Bucket | "all";
  className?: string;
}) {
  return (
    <div aria-hidden className={cn("h-3 overflow-hidden rounded-full bg-secondary", className)}>
      <div className="flex h-full gap-0.5 motion-safe:animate-reveal">
        {ORDER.filter((b) => counts[b] > 0).map((b) => (
          <span
            key={b}
            title={`${BUCKET_META[b].label}: ${counts[b]}`}
            style={{ flexGrow: counts[b] }}
            className={cn(
              "min-w-1.5 basis-0 transition-[flex-grow,opacity] duration-500",
              BUCKET_META[b].bar,
              selected !== "all" && selected !== b && "opacity-25"
            )}
          />
        ))}
      </div>
    </div>
  );
}
