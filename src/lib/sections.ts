import {
  Activity,
  BarChart3,
  Bot,
  CalendarCheck,
  History,
  Map,
  Send,
  Shield,
  Zap,
  type LucideIcon,
} from "lucide-react";

/** Uma aba de seção: um link para outra tela do mesmo grupo (ex.: Relatórios). */
export type SectionItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Caminhos que deixam esta aba marcada. Sem isso, vale o próprio `to` (sem a busca). */
  match?: string[];
};

/** Relatórios: o que aconteceu e como o time está indo. */
export const reportSections: SectionItem[] = [
  { to: "/visao-geral", label: "Visão geral", icon: BarChart3, match: ["/visao-geral", "/portfolio"] },
  { to: "/metricas", label: "Ritmo da equipe", icon: Activity },
  { to: "/movimentacoes", label: "Movimentações", icon: History },
];

/** Configurações: Usuários e Disparos só para o Admin. */
export function settingsSections(isAdmin: boolean): SectionItem[] {
  const ai: SectionItem = { to: "/automacao-ia", label: "Automação IA", icon: Bot };
  if (!isAdmin) return [ai];
  return [
    { to: "/admin", label: "Usuários", icon: Shield },
    ai,
    { to: "/configuracoes/disparos", label: "Disparos", icon: Send },
  ];
}

/** Planning (só Admin) e as Sprints da equipe, que ficam junto dele. */
export const planningSections: SectionItem[] = [
  { to: "/planning", label: "Planning semanal", icon: CalendarCheck },
  { to: "/sprints", label: "Sprints da equipe", icon: Zap },
];

/** Telas de dentro de um projeto. */
export function projectSections(projectId: string): SectionItem[] {
  return [
    { to: `/sprints?project=${projectId}`, label: "Sprints", icon: Zap, match: ["/sprints", "/sprint-board"] },
    { to: `/roadmap?project=${projectId}`, label: "Roadmap", icon: Map, match: ["/roadmap"] },
  ];
}

/** O caminho (sem a busca) está em uma das rotas da lista? */
export function pathMatches(pathname: string, routes: string[]): boolean {
  return routes.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export function sectionMatches(item: SectionItem, pathname: string): boolean {
  return pathMatches(pathname, item.match ?? [item.to.split("?")[0]]);
}
