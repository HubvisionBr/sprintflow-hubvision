import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import {
  LayoutDashboard,
  BarChart3,
  Map,
  Zap,
  LogOut,
  Flame,
  Shield,
  Bot,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { rememberLastProject } from "@/lib/last-project";

type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Leva o projeto atual junto na URL. */
  contextual: boolean;
  /** Rotas que mantêm este item marcado como tela atual. */
  match: string[];
};

const navItems: NavItem[] = [
  { to: "/dashboard", label: "Projetos", icon: LayoutDashboard, contextual: false, match: ["/dashboard", "/log", "/project"] },
  { to: "/visao-geral", label: "Visão geral", icon: BarChart3, contextual: false, match: ["/visao-geral", "/portfolio"] },
  { to: "/sprints", label: "Sprints", icon: Zap, contextual: true, match: ["/sprints", "/sprint-board"] },
  { to: "/roadmap", label: "Roadmap", icon: Map, contextual: true, match: ["/roadmap"] },
  { to: "/automacao-ia", label: "Automação IA", icon: Bot, contextual: false, match: ["/automacao-ia"] },
];

const adminItem: NavItem = { to: "/admin", label: "Usuários", icon: Shield, contextual: false, match: ["/admin"] };

// Ícones flutuantes, sem caixa nem fundo. No hover (ou foco) o nome aparece ao lado com
// um fade de opacidade; atrás do nome há um desfoque que se dissolve nas bordas, para o
// texto ficar legível sobre o conteúdo sem parecer uma etiqueta recortada.
const railItem =
  "group relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full " +
  "text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const railLabel =
  "pointer-events-none absolute left-full top-1/2 isolate ml-1 hidden -translate-y-1/2 whitespace-nowrap px-3 py-1.5 " +
  "text-sm font-medium text-foreground opacity-0 transition-opacity duration-200 " +
  "group-hover:opacity-100 group-focus-visible:opacity-100 md:block " +
  "before:absolute before:-inset-x-5 before:-inset-y-3 before:-z-10 before:bg-background/80 before:backdrop-blur-md " +
  "before:content-[''] before:[mask-image:radial-gradient(closest-side,black_55%,transparent)]";

export function AppLayout({
  children,
  fullHeight = false,
}: {
  children: React.ReactNode;
  fullHeight?: boolean;
}) {
  const { signOut, user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const location = useLocation();

  const urlProject = new URLSearchParams(location.search).get("project");
  const isLogRoute = location.pathname === "/log";

  // Guarda o último projeto aberto só para sugeri-lo primeiro no seletor.
  useEffect(() => {
    if (urlProject && !isLogRoute) rememberLastProject(urlProject);
  }, [urlProject, isLogRoute]);

  // Sprints e Roadmap só carregam um projeto enquanto você está dentro dele.
  // Fora de um projeto, os dois abrem o seletor de projetos.
  const projectId = isLogRoute ? null : urlProject;
  const buildHref = (item: NavItem) =>
    item.contextual && projectId ? `${item.to}?project=${projectId}` : item.to;

  const items = isAdmin ? [...navItems, adminItem] : navItems;
  const isActive = (item: NavItem) =>
    item.match.some((m) => location.pathname === m || location.pathname.startsWith(`${m}/`));

  const initial = (user?.email ?? "?").slice(0, 1).toUpperCase();

  // Sequência do dia: quantas tarefas diferentes eu movi para "Concluído" hoje.
  // A chama só aparece a partir de 3 e some sozinha na virada do dia.
  const today = new Date();
  const dayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
  const { data: doneToday = 0 } = useQuery({
    queryKey: ["done-today", user?.id, dayKey],
    enabled: !!user?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("roadmap_item_activity")
        .select("roadmap_item_id")
        .eq("user_id", user!.id)
        .eq("action", "status_change")
        .eq("to_value", "done")
        .gte("created_at", start.toISOString());
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.roadmap_item_id)).size;
    },
  });

  return (
    <div className="app-root flex h-screen flex-col overflow-hidden">
      {/* A rolagem acontece aqui dentro, não na janela: assim a barra de rolagem fica
          por cima do fundo da página, sem a faixa lisa que o navegador reserva para ela. */}
      <div
        className={cn(
          "app-scroll flex min-h-0 flex-1 flex-col",
          fullHeight ? "overflow-hidden" : "overflow-y-auto"
        )}
      >
      {/* Faixa do topo: fica presa enquanto a página rola, com um desfoque do que passa
          por baixo e uma linha bem leve na base separando-a do conteúdo. */}
      <header className="no-print sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border/70 px-4 backdrop-blur-md md:px-5">
        <Link
          to="/dashboard"
          className="rounded-md font-display text-2xl font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sprint<span className="text-primary">Flow</span>
        </Link>

        <div className="flex min-w-0 items-center gap-1">
          {doneToday >= 3 && (
            <span
              className="mr-1 flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums text-primary animate-fade-in"
              title={`Em chamas: ${doneToday} tarefas concluídas hoje`}
              aria-label={`Sequência de hoje: ${doneToday} tarefas concluídas`}
            >
              <Flame className="h-4 w-4" />
              {doneToday}
            </span>
          )}
          <div className="flex min-w-0 items-center gap-2 pr-1" title={user?.email ?? undefined}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
              {initial}
            </span>
            <span className="hidden truncate text-sm text-muted-foreground sm:block">{user?.email}</span>
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            aria-label="Sair"
            title="Sair"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-destructive focus-visible:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mesma navegação em todas as telas. No desktop os ícones flutuam fixos no alto
          da janela, logo abaixo da faixa do topo; em telas estreitas viram uma fileira abaixo do topo. */}
      {/* Linha vertical leve que separa a coluna de ícones do conteúdo (só no desktop). */}
      <div
        aria-hidden
        className="no-print pointer-events-none fixed bottom-0 left-[4.75rem] top-14 z-20 hidden w-px bg-border/70 md:block"
      />

      <nav
        aria-label="Navegação principal"
        className="no-print z-40 flex shrink-0 items-center gap-1 overflow-x-auto px-3 py-2 md:fixed md:left-4 md:top-[4.5rem] md:flex-col md:gap-2 md:overflow-visible md:p-0"
      >
        {items.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={buildHref(item)}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(railItem, active && "text-primary hover:text-primary focus-visible:text-primary")}
            >
              <Icon className="h-5 w-5" />
              <span className={railLabel}>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <main className={cn("md:pl-[4.75rem]", fullHeight ? "min-h-0 flex-1 overflow-hidden" : "flex-1")}>
        {fullHeight ? (
          <div className="mx-auto h-full w-full max-w-[1600px] animate-fade-in">{children}</div>
        ) : (
          <div className="mx-auto w-full max-w-[1600px] animate-fade-in px-4 pb-10 pt-2 sm:px-6 md:pt-4 lg:px-8">{children}</div>
        )}
      </main>
      </div>
    </div>
  );
}
