import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Cabeçalho único de página: mesmo título, subtítulo e posição das ações em todas as telas. */
export function PageHeader({
  title,
  description,
  onBack,
  backLabel = "Voltar",
  titleExtra,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Só para telas que ficam dentro de outra (projeto → sprint → quadro). */
  onBack?: () => void;
  backLabel?: string;
  /** Controle pequeno colado ao título (ex.: editar sprint). */
  titleExtra?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        {onBack && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label={backLabel}
            title={backLabel}
            className="no-print -ml-2 mt-0.5 h-9 w-9 shrink-0 hover:bg-primary/10 hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="truncate font-display text-2xl font-bold tracking-tight">{title}</h1>
            {titleExtra}
          </div>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
