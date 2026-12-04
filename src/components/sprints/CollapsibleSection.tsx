import { useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const tones = {
  default: { card: "", icon: "text-primary", badge: "bg-muted text-muted-foreground" },
  danger: { card: "border-destructive/30", icon: "text-destructive", badge: "bg-destructive/10 text-destructive" },
  warning: { card: "border-warning/30", icon: "text-warning", badge: "bg-warning/15 text-warning" },
};

/** Bloco que abre e fecha ao clicar no título, para a tela não virar uma lista sem fim. */
export function CollapsibleSection({
  icon: Icon,
  title,
  subtitle,
  count,
  tone = "default",
  defaultOpen = false,
  extra,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  count?: number;
  tone?: keyof typeof tones;
  defaultOpen?: boolean;
  /** Controles à direita do título (não abrem/fecham o bloco). */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const t = tones[tone];
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <Card className={cn("overflow-hidden", t.card)}>
        <div className="flex items-center gap-2 pr-3">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40 md:px-5">
            <Icon className={cn("h-4 w-4 shrink-0", t.icon)} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold">{title}</span>
                {count !== undefined && (
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", t.badge)}>{count}</span>
                )}
              </span>
              {subtitle && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>}
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          </CollapsibleTrigger>
          {extra}
        </div>
        <CollapsibleContent className="border-t px-4 py-4 md:px-5">{children}</CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
