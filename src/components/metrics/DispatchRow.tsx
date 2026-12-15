import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** Um disparo na lista: para onde vai, quando sai, configurar e ligar. */
export function DispatchRow({
  icon: Icon,
  title,
  target,
  next,
  enabled,
  problem,
  pending,
  onToggle,
  onConfigure,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Para onde vai: "WhatsApp de 3 gestores". */
  target: string;
  /** Quando sai: "próximo: sex, 18/12 às 18h". Só aparece ligado. */
  next?: string | null;
  enabled: boolean;
  /** Algo que impede ou impediu o envio. */
  problem?: string | null;
  pending?: boolean;
  onToggle: (enabled: boolean) => void;
  onConfigure: () => void;
  /** Ação própria do disparo (ex.: Revisar textos). */
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 md:px-5">
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
          enabled ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {target} · {enabled ? (next ?? "ligado") : "desligado"}
        </p>
        {problem && <p className="mt-0.5 text-sm text-destructive">{problem}</p>}
      </div>
      <Switch
        checked={enabled}
        disabled={pending}
        onCheckedChange={onToggle}
        aria-label={`Ligar ${title}`}
        className="sm:order-last"
      />
      <div className="flex w-full gap-2 sm:w-auto">
        {children}
        <Button
          variant="outline"
          size="sm"
          className="flex-1 sm:flex-none"
          onClick={onConfigure}
          aria-label={`Configurar ${title}`}
        >
          Configurar
        </Button>
      </div>
    </li>
  );
}
