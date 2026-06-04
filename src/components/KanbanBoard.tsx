import { cn } from "@/lib/utils";

export interface KanbanItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; className?: string };
  tag?: { label: string; className?: string };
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
}

export function KanbanBoard({ columns, items, getItemStatus }: KanbanBoardProps) {
  return (
    <div className="flex h-full gap-4 overflow-x-auto pb-4">
      {columns.map((col) => {
        const colItems = items.filter((item) => getItemStatus(item) === col.key);
        return (
          <div
            key={col.key}
            className="flex w-80 shrink-0 flex-col rounded-xl bg-muted/30 p-4 border border-border/50"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <div className={cn("h-3 w-3 rounded-full shrink-0", col.colorClass ?? "bg-muted-foreground")} />
                <h3 className="font-semibold text-foreground truncate">{col.label}</h3>
              </div>
              <span className="shrink-0 text-xs font-medium text-muted-foreground bg-background px-2 py-0.5 rounded-full border shadow-sm">
                {colItems.length}
              </span>
            </div>

            <div className="flex flex-col gap-3 overflow-y-auto min-h-[150px]">
              {colItems.map((item) => (
                <div
                  key={item.id}
                  onClick={item.onClick}
                  className={cn(
                    "group relative rounded-lg border bg-card p-3 shadow-sm transition-all",
                    item.onClick && "cursor-pointer hover:shadow hover:-translate-y-0.5"
                  )}
                >
                  <div className="mb-2 pr-6">
                    {item.tag && (
                      <span
                        className={cn(
                          "inline-block mb-1.5 px-1.5 py-0.5 text-[10px] font-bold tracking-wide rounded uppercase",
                          item.tag.className
                        )}
                      >
                        {item.tag.label}
                      </span>
                    )}
                    <p className="text-sm font-medium leading-snug break-words line-clamp-3">
                      {item.title}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-3">
                    <p
                      className="text-xs text-muted-foreground truncate flex-1 min-w-0"
                      title={item.subtitle}
                    >
                      {item.subtitle}
                    </p>
                    {item.badge && (
                      <span
                        className={cn(
                          "shrink-0 px-2 py-0.5 text-[10px] rounded-full whitespace-nowrap",
                          item.badge.className
                        )}
                      >
                        {item.badge.label}
                      </span>
                    )}
                  </div>
                  {item.actions && (
                    <div
                      className="absolute top-1.5 right-1.5 flex items-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.actions}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
