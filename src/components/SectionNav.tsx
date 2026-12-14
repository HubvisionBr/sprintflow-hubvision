import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { sectionMatches, type SectionItem } from "@/lib/sections";

/**
 * Abas de uma seção (ex.: Relatórios → Visão geral · Ritmo da equipe · Movimentações).
 * Cada aba é uma tela própria, então são links sublinhados, diferentes das abas em
 * "pílula" que existem dentro de cada tela. Com uma aba só, não aparece nada.
 */
export function SectionNav({
  items,
  label,
  className,
}: {
  items: SectionItem[];
  /** Nome da seção para leitores de tela. */
  label: string;
  className?: string;
}) {
  const { pathname } = useLocation();
  if (items.length < 2) return null;

  return (
    <nav
      aria-label={label}
      className={cn("no-print -mx-1 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border", className)}
    >
      {items.map((item) => {
        const active = sectionMatches(item, pathname);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-md px-3 py-2.5 text-sm font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
              active
                ? "text-foreground after:bg-primary"
                : "text-muted-foreground after:bg-transparent hover:text-foreground"
            )}
          >
            <Icon className={cn("h-4 w-4", active && "text-primary")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
