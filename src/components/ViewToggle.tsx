import { LayoutList, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ViewToggleProps {
  view: "list" | "kanban";
  onChange: (view: "list" | "kanban") => void;
}

export function ViewToggle({ view, onChange }: ViewToggleProps) {
  return (
    <div className="flex rounded-lg border border-border">
      <Button
        variant="ghost"
        size="sm"
        className={cn("rounded-r-none px-2.5", view === "list" && "bg-secondary")}
        onClick={() => onChange("list")}
      >
        <LayoutList className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={cn("rounded-l-none px-2.5", view === "kanban" && "bg-secondary")}
        onClick={() => onChange("kanban")}
      >
        <Columns3 className="h-4 w-4" />
      </Button>
    </div>
  );
}
