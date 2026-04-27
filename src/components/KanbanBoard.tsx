import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface KanbanItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; className?: string };
  userId: string;
  actions?: React.ReactNode;
  onClick?: () => void;
}

interface KanbanColumn {
  key: string;
  label: string;
  colorClass?: string;
}

interface KanbanBoardProps {
  columns: KanbanColumn[];
  items: KanbanItem[];
  getItemStatus: (item: KanbanItem) => string;
  onStatusChange: (itemId: string, newStatus: string) => void;
  currentUserId?: string;
}

export function KanbanBoard({ columns, items, getItemStatus, onStatusChange, currentUserId }: KanbanBoardProps) {
  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const newStatus = result.destination.droppableId;
    const itemId = result.draggableId;
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    if (currentUserId && item.userId !== currentUserId) return;
    if (getItemStatus(item) === newStatus) return;
    onStatusChange(itemId, newStatus);
  };

  const columnItems = (key: string) => items.filter((i) => getItemStatus(i) === key);

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <div className="grid auto-cols-fr grid-flow-col gap-4 overflow-x-auto pb-2">
        {columns.map((col) => (
          <div key={col.key} className="min-w-[240px]">
            <div className="mb-3 flex items-center gap-2">
              <div className={cn("h-2.5 w-2.5 rounded-full", col.colorClass ?? "bg-muted-foreground")} />
              <h4 className="text-sm font-semibold text-foreground">{col.label}</h4>
              <span className="ml-auto text-xs text-muted-foreground">{columnItems(col.key).length}</span>
            </div>
            <Droppable droppableId={col.key}>
              {(provided, snapshot) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className={cn(
                    "min-h-[120px] space-y-2 rounded-xl border border-dashed border-border p-2 transition-colors",
                    snapshot.isDraggingOver && "border-primary/50 bg-primary/5"
                  )}
                >
                  {columnItems(col.key).map((item, index) => {
                    const isDraggable = !currentUserId || item.userId === currentUserId;
                    return (
                      <Draggable key={item.id} draggableId={item.id} index={index} isDragDisabled={!isDraggable}>
                        {(provided, snapshot) => (
                          <Card
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            onClick={item.onClick}
                            className={cn(
                              "p-3 transition-shadow",
                              snapshot.isDragging && "shadow-lg ring-2 ring-primary/20",
                              !isDraggable && "opacity-70 cursor-default",
                              item.onClick && "cursor-pointer hover:shadow-md"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium leading-tight line-clamp-2 break-words">{item.title}</p>
                                {item.subtitle && (
                                  <p className="mt-1 text-xs text-muted-foreground truncate" title={item.subtitle}>{item.subtitle}</p>
                                )}
                              </div>
                              {item.badge && (
                                <Badge variant="outline" className={cn("shrink-0 text-[10px] max-w-[80px] truncate", item.badge.className)}>
                                  {item.badge.label}
                                </Badge>
                              )}
                            </div>
                            {item.actions && <div className="mt-2 flex justify-end gap-1">{item.actions}</div>}
                          </Card>
                        )}
                      </Draggable>
                    );
                  })}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </div>
        ))}
      </div>
    </DragDropContext>
  );
}
