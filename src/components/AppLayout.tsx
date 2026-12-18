import { Fragment, Suspense, lazy, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useManagerAccess } from "@/hooks/useManagerAccess";
import { profileLabel, useProfileIndex } from "@/hooks/useProfiles";
import { UserAvatar } from "@/components/UserAvatar";
import { ProfileDialog } from "@/components/ProfileDialog";
import { NotificationBell } from "@/components/NotificationBell";
import { HelpMenu } from "@/components/help/HelpMenu";
import { navTourId } from "@/lib/tour";
import {
  LayoutDashboard,
  BarChart3,
  Zap,
  LogOut,
  Flame,
  ListChecks,
  CalendarCheck,
  Settings,
  Gauge,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { rememberLastProject } from "@/lib/last-project";
import { pathMatches, reportSections, sectionMatches, settingsSections } from "@/lib/sections";

// Aviso de gravação da reunião em andamento (só o Admin grava; carrega à parte).
const TeamWeekButton = lazy(() => import("@/components/TeamWeekButton").then((m) => ({ default: m.TeamWeekButton })));
const RecordingPill = lazy(() => import("@/components/planning/RecordingPill").then((m) => ({ default: m.RecordingPill })));

type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** A tela atual pertence a este item? (recebe o caminho e a busca da URL) */
  match: (pathname: string, search: URLSearchParams) => boolean;
  /** Fica no pé do menu, separado dos outros. */
  footer?: boolean;
};

// Sprints e Roadmap de um projeto são telas de dentro dele (abas no topo do projeto);
// sem projeto, /sprints e /sprint-board são as Sprints da equipe.
const insideProject = (pathname: string, search: URLSearchParams) =>
  pathMatches(pathname, ["/roadmap"]) ||
  (pathMatches(pathname, ["/sprints", "/sprint-board"]) && !!search.get("project"));
const teamSprints = (pathname: string, search: URLSearchParams) =>
  pathMatches(pathname, ["/sprints", "/sprint-board"]) && !search.get("project");

const projectsItem: NavItem = {
  to: "/dashboard",
  label: "Projetos",
  icon: LayoutDashboard,
  match: (p, q) => pathMatches(p, ["/dashboard", "/log", "/project", "/bugs", "/backlog-sem-projeto"]) || insideProject(p, q),
};
const myTasksItem: NavItem = {
  to: "/minhas-tarefas",
  label: "Minhas tarefas",
  icon: ListChecks,
  match: (p) => pathMatches(p, ["/minhas-tarefas"]),
};
// O Admin vê o Planning (com as Sprints da equipe numa aba); os outros, só as Sprints da equipe.
const planningItem: NavItem = {
  to: "/planning",
  label: "Planning",
  icon: CalendarCheck,
  match: (p, q) => pathMatches(p, ["/planning"]) || teamSprints(p, q),
};
const teamSprintsItem: NavItem = {
  to: "/sprints",
  label: "Sprints da equipe",
  icon: Zap,
  match: teamSprints,
};
const reportsItem: NavItem = {
  to: "/visao-geral",
  label: "Relatórios",
  icon: BarChart3,
  match: (p) => reportSections.some((s) => sectionMatches(s, p)),
};
// Só para o gestor (que não vê os outros itens) e para quem dá suporte a ele.
const managerItem: NavItem = {
  to: "/gestor",
  label: "Gestor",
  icon: Gauge,
  match: (p) => pathMatches(p, ["/gestor"]),
};
const settingsItem = (isAdmin: boolean): NavItem => {
  const sections = settingsSections(isAdmin);
  return {
    to: sections[0].to,
    label: "Configurações",
    icon: Settings,
    match: (p) => pathMatches(p, ["/configuracoes"]) || sections.some((s) => sectionMatches(s, p)),
    footer: true,
  };
};

// Ícones flutuantes, sem caixa nem fundo. Com o mouse em qualquer ponto da coluna (grupo
// "rail") todos os nomes aparecem ao lado, menores e em tom apagado; o item sob o ponteiro
// (grupo do próprio link) cresce com uma transição suave e ganha a cor do texto. O nome faz
// parte do link, então dá para clicar nele também. Atrás da coluna inteira entra um único
// painel desfocado (o ::before do <nav>), que some suavemente para a direita.
const railItem =
  "group relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full " +
  "text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Só recebe o mouse enquanto está visível: escondido, não pode "acender" o menu sozinho.
const railLabel =
  "pointer-events-none absolute left-full top-1/2 isolate ml-1 hidden -translate-y-1/2 origin-left scale-90 whitespace-nowrap px-3 py-1.5 " +
  "text-sm font-medium text-muted-foreground/70 opacity-0 transition-[opacity,color,transform] duration-200 ease-out md:block " +
  "group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 " +
  "group-hover:scale-110 group-hover:text-foreground group-focus-visible:scale-110 group-focus-visible:text-foreground";

// Gaveta atrás da coluna aberta: sólida, da faixa do topo até o pé da janela, com borda e
// sombra leves e uma entrada curta (fade + deslize). Sólida de propósito: o conteúdo da
// página não vaza por trás dos nomes. Também é a área de hover que segura o menu aberto nos
// vãos entre os nomes; fechada, não recebe o mouse.
const railBackdrop =
  "md:before:pointer-events-none md:before:fixed md:before:bottom-0 md:before:left-0 md:before:top-14 md:before:-z-10 md:before:w-56 " +
  "md:before:border-r md:before:border-border md:before:bg-background md:before:content-[''] " +
  "md:before:shadow-[12px_0_32px_-16px_rgb(0_0_0/0.16)] " +
  "md:before:-translate-x-2 md:before:opacity-0 md:before:transition-[opacity,transform] md:before:duration-200 md:before:ease-out " +
  "md:hover:before:pointer-events-auto md:hover:before:translate-x-0 md:hover:before:opacity-100 " +
  "md:focus-within:before:translate-x-0 md:focus-within:before:opacity-100";

export function AppLayout({
  children,
  fullHeight = false,
}: {
  children: React.ReactNode;
  fullHeight?: boolean;
}) {
  const { signOut, user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const { data: managerAccess } = useManagerAccess();
  const location = useLocation();

  const urlProject = new URLSearchParams(location.search).get("project");
  const isLogRoute = location.pathname === "/log";

  // Guarda o último projeto aberto só para sugeri-lo primeiro no seletor.
  useEffect(() => {
    if (urlProject && !isLogRoute) rememberLastProject(urlProject);
  }, [urlProject, isLogRoute]);

  const items: NavItem[] =
    managerAccess === "manager"
      ? [managerItem]
      : [
          projectsItem,
          myTasksItem,
          isAdmin ? planningItem : teamSprintsItem,
          reportsItem,
          ...(managerAccess ? [managerItem] : []),
          settingsItem(!!isAdmin),
        ];
  const search = new URLSearchParams(location.search);
  const isActive = (item: NavItem) => item.match(location.pathname, search);

  const me = useProfileIndex().get(user?.id ?? "");
  const [profileOpen, setProfileOpen] = useState(false);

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
          por cima do fundo da página, sem a faixa lisa que o navegador reserva para ela.
          "relative" prende aqui o que é absoluto (textos só para leitor de tela): solto, ele
          esticava a janela e aparecia uma segunda barra de rolagem. */}
      <div
        className={cn(
          "app-scroll relative flex min-h-0 flex-1 flex-col",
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
          <span data-tour="bell" className="flex">
            <NotificationBell />
          </span>
          <HelpMenu />
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            data-tour="profile"
            title={`Meu perfil · ${user?.email ?? ""}`}
            className="flex min-w-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserAvatar profile={me ?? { email: user?.email ?? null }} />
            <span className="hidden truncate text-sm text-muted-foreground sm:block">
              {profileLabel(me ?? { email: user?.email ?? null })}
            </span>
          </button>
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

      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />

      {/* Mesma navegação em todas as telas. No desktop os ícones flutuam fixos no alto
          da janela, logo abaixo da faixa do topo; em telas estreitas viram uma fileira abaixo do topo. */}
      {/* Linha vertical leve que separa a coluna de ícones do conteúdo (só no desktop). */}
      <div
        aria-hidden
        className="no-print pointer-events-none fixed bottom-0 left-[4.75rem] top-14 z-20 hidden w-px bg-border/70 md:block"
      />

      <nav
        aria-label="Navegação principal"
        data-tour="nav"
        className={cn(
          "group/rail no-print z-40 flex shrink-0 items-center gap-1 overflow-x-auto px-3 py-2 md:fixed md:left-4 md:top-[4.5rem] md:flex-col md:gap-2 md:overflow-visible md:p-0",
          railBackdrop
        )}
      >
        {items.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <Fragment key={item.label}>
            {item.footer && (
              <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border md:mx-0 md:my-1 md:h-px md:w-6" />
            )}
            <Link
              to={item.to}
              aria-label={item.label}
              data-tour={navTourId(item.label)}
              aria-current={active ? "page" : undefined}
              className={cn(railItem, active && "text-primary hover:text-primary focus-visible:text-primary")}
            >
              <Icon className="h-5 w-5" />
              <span className={cn(railLabel, active && "text-primary/70 group-hover:text-primary")}>{item.label}</span>
            </Link>
            </Fragment>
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
      {user && managerAccess !== "manager" && (
        <Suspense fallback={null}>
          <TeamWeekButton />
        </Suspense>
      )}
      {isAdmin && (
        <Suspense fallback={null}>
          <RecordingPill />
        </Suspense>
      )}
      </div>
    </div>
  );
}
