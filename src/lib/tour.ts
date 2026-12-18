/**
 * Tutorial guiado: os passos mudam conforme o perfil. Cada passo acende na tela o elemento com
 * `data-tour="<target>"`; sem alvo (ou alvo fora da tela), o cartão aparece no centro.
 */
export type TourProfile = {
  isAdmin: boolean;
  /** "manager" = o gestor (só usa a tela dele); "support" = também vê a tela; null = não vê. */
  managerAccess: "manager" | "support" | null | undefined;
};

export type TourStep = {
  id: string;
  title: string;
  body: string;
  /** Valor de `data-tour` do que se acende. */
  target?: string;
  /** Tela onde o alvo está; o tutorial abre essa tela antes de mostrar o passo. */
  route?: string;
};

const welcome = (manager: boolean): TourStep => ({
  id: "welcome",
  title: "Boas-vindas ao SprintFlow",
  body: manager
    ? "Em poucos passos você vê onde acompanhar a semana do time, as horas e os seus pedidos."
    : "Em poucos passos você vê onde ficam as suas atividades, como registrar o tempo e onde acompanhar o time.",
});

const bell: TourStep = {
  id: "bell",
  target: "bell",
  title: "Avisos",
  body: "O sininho mostra o que precisa da sua atenção: atividades novas para você, impedimentos, testes e pedidos. Clique em um aviso para ir direto ao assunto.",
};

const profile: TourStep = {
  id: "profile",
  target: "profile",
  title: "Seu perfil",
  body: "Aqui você troca nome e foto e ajusta a sua jornada de trabalho, que é usada no relógio e nas horas.",
};

const help: TourStep = {
  id: "help",
  target: "help",
  title: "Sempre que precisar",
  body: "Este botão abre o tutorial de novo e a lista de novidades. Quando algo novo chegar na plataforma, ele avisa.",
};

const managerSteps = (onlyManager: boolean): TourStep[] => [
  {
    id: "manager-page",
    target: onlyManager ? undefined : "nav-gestor",
    route: onlyManager ? "/gestor" : undefined,
    title: "Tela do Gestor",
    body: "Um resumo da sprint da semana: o que foi planejado, o que está andando, o que travou e o que já foi entregue.",
  },
  {
    id: "manager-live",
    target: "manager-live",
    route: "/gestor",
    title: "Fazendo agora",
    body: "Quem está trabalhando em quê neste momento, com o tempo do relógio contando ao vivo.",
  },
  {
    id: "manager-hours",
    target: "manager-hours",
    route: "/gestor",
    title: "Horas da equipe",
    body: "As horas de cada pessoa por dia. Vale sempre o tempo que a pessoa informou; o relógio aparece ao lado como referência.",
  },
  {
    id: "manager-request",
    target: "manager-request",
    route: "/gestor",
    title: "Novo pedido",
    body: "Peça uma atividade ao time. Escreva do seu jeito: a IA organiza o pedido e ele chega para quem monta a semana.",
  },
];

/** Os passos para o perfil, na ordem em que aparecem. */
export function tourSteps({ isAdmin, managerAccess }: TourProfile): TourStep[] {
  if (managerAccess === "manager") {
    return [welcome(true), ...managerSteps(true), bell, profile, help];
  }
  const steps: TourStep[] = [
    welcome(false),
    {
      id: "nav",
      target: "nav",
      title: "Menu principal",
      body: "Tudo começa por aqui. Passe o mouse sobre os ícones para ver o nome de cada tela.",
    },
    {
      id: "projects",
      target: "nav-projetos",
      title: "Projetos",
      body: "Todos os projetos, com o Diário de atividades, os Bugs, o Teste e as Tarefas avulsas. Abra um projeto para ver as sprints e o roadmap dele.",
    },
    {
      id: "my-tasks",
      target: "nav-minhas-tarefas",
      title: "Minhas tarefas",
      body: "As suas atividades de todos os projetos. Ao colocar uma em Fazendo, o relógio começa a contar sozinho, só dentro do expediente. Ao entregar, confira o tempo: vale sempre o que você informar.",
    },
    isAdmin
      ? {
          id: "planning",
          target: "nav-planning",
          title: "Planning",
          body: "Monte a semana do time: escolha os participantes, distribua as atividades e acompanhe as Sprints da equipe na aba ao lado.",
        }
      : {
          id: "team-sprints",
          target: "nav-sprints-da-equipe",
          title: "Sprints da equipe",
          body: "A sprint da semana com as atividades de todos, a mais recente primeiro. Filtre por pessoa para ver só as suas.",
        },
    {
      id: "reports",
      target: "nav-relatorios",
      title: "Relatórios",
      body: "Visão geral dos projetos, ritmo da equipe e as movimentações das atividades.",
    },
    ...(managerAccess === "support" ? managerSteps(false).slice(0, 1) : []),
    {
      id: "settings",
      target: "nav-configuracoes",
      title: "Configurações",
      body: isAdmin
        ? "Usuários e permissões, a Automação IA e os Disparos, onde ficam o resumo diário e o relatório semanal."
        : "A Automação IA, para registrar atividades direto do seu editor de código.",
    },
    bell,
    {
      id: "team-week",
      target: "team-week",
      title: "Semana do time",
      body: "Este botão no canto mostra o andamento da semana: quantas atividades já foram concluídas e o que falta.",
    },
    profile,
    help,
  ];
  return steps;
}

/** Valor de `data-tour` de um item do menu: "Minhas tarefas" → "nav-minhas-tarefas". */
export function navTourId(label: string): string {
  const slug = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `nav-${slug}`;
}

/** Onde o cartão fica em relação ao alvo: embaixo, em cima, ao lado ou no centro. */
export type CardPlacement = { top: number; left: number; side: "below" | "above" | "right" | "center" };

export function placeCard(
  target: { top: number; left: number; width: number; height: number } | null,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 14
): CardPlacement {
  const margin = 12;
  const clampX = (x: number) => Math.min(Math.max(margin, x), Math.max(margin, viewport.width - card.width - margin));
  const clampY = (y: number) => Math.min(Math.max(margin, y), Math.max(margin, viewport.height - card.height - margin));
  if (!target) {
    return { top: clampY((viewport.height - card.height) / 2), left: clampX((viewport.width - card.width) / 2), side: "center" };
  }
  const centerX = target.left + target.width / 2 - card.width / 2;
  // Alvo alto e estreito à esquerda (o menu no computador): o cartão vai ao lado.
  if (target.height > card.height && target.left + target.width + gap + card.width <= viewport.width - margin) {
    return { top: clampY(target.top), left: target.left + target.width + gap, side: "right" };
  }
  const below = target.top + target.height + gap;
  if (below + card.height <= viewport.height - margin) return { top: below, left: clampX(centerX), side: "below" };
  const above = target.top - gap - card.height;
  if (above >= margin) return { top: above, left: clampX(centerX), side: "above" };
  return { top: clampY(viewport.height - card.height - margin), left: clampX(centerX), side: "center" };
}
