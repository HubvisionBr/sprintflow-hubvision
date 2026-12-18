import { supabase } from "@/integrations/supabase/client";
import { isMissingFunction } from "@/lib/plan-origin";
import type { TourProfile } from "@/lib/tour";

/**
 * Novidades da plataforma. Cada entrega nova entra no topo da lista com um id novo; a janela abre
 * sozinha para quem ainda não viu alguma novidade que pode abrir. O que cada pessoa já viu fica no
 * banco (migration 20270115000000_novidades_vistas); sem ela, fica só neste navegador.
 */
export type NewsAudience = "member" | "admin" | "manager";

export type NewsItem = {
  id: string;
  /** Dia da entrega (AAAA-MM-DD). */
  date: string;
  title: string;
  body: string;
  /** Quem vê: member = quem usa as telas do time; admin; manager = gestor e quem dá suporte a ele. */
  audience: NewsAudience[];
  /** Para onde o botão leva. O gestor pode ir para outra tela (ele só abre a dele). */
  to: string;
  managerTo?: string;
  cta: string;
};

export const NEWS: NewsItem[] = [
  {
    id: "2026-12-18-skins-redesenhadas",
    date: "2026-12-18",
    title: "Skins redesenhadas",
    body: "Os personagens da loja ganharam um desenho novo: chapéus, cabelos e roupas com curvas, sombra e brilho, no mesmo pixel do rosto. Os cartões dos quadros também não deixam mais texto vazar da borda.",
    audience: ["member", "admin"],
    to: "/dashboard",
    cta: "Ver a loja",
  },
  {
    id: "2026-12-18-teste-proprio",
    date: "2026-12-18",
    title: "Teste próprio: você mesmo testa e conclui",
    body: "Ao mandar para Testando, diga quem vai testar. Se você consegue testar sozinho, não precisa das perguntas e você mesmo conclui. Se não consegue, responde as 4 perguntas e vai para o QA. Dá para passar para o QA depois.",
    audience: ["member", "admin"],
    to: "/minhas-tarefas",
    cta: "Ver minhas atividades",
  },
  {
    id: "2026-12-18-loja-de-skins",
    date: "2026-12-18",
    title: "Moedas e skins na Corrida da Inovação",
    body: "Todo mês a sua nota vira moedas, e elas compram skins para o seu personagem no pódio e na pista. Cada temporada tem skins que somem quando o mês acaba.",
    audience: ["member", "admin"],
    to: "/dashboard",
    cta: "Abrir a Loja",
  },
  {
    id: "2026-12-18-tempo-do-relogio",
    date: "2026-12-18",
    title: "Tempo informado e tempo do relógio lado a lado",
    body: "Na atividade aparecem as duas horas: a que a pessoa informou, que é a que vale, e a que o relógio mediu, como referência.",
    audience: ["member", "admin", "manager"],
    to: "/minhas-tarefas",
    managerTo: "/gestor",
    cta: "Ver atividades",
  },
  {
    id: "2026-12-17-participantes-do-planning",
    date: "2026-12-17",
    title: "Participantes do planning",
    body: "Escolha quem participa da semana. As atividades vão só para essas pessoas e as horas do planning somam só a capacidade delas.",
    audience: ["admin"],
    to: "/planning",
    cta: "Abrir o Planning",
  },
  {
    id: "2026-12-17-relogio-ao-vivo",
    date: "2026-12-17",
    title: "Relógio ao vivo",
    body: "O tempo de quem está em Fazendo aparece contando em todos os quadros. Na tela do Gestor, o bloco Fazendo agora mostra quem está em quê.",
    audience: ["member", "admin", "manager"],
    to: "/minhas-tarefas",
    managerTo: "/gestor",
    cta: "Ver o relógio",
  },
  {
    id: "2026-12-17-quadro-da-sprint",
    date: "2026-12-17",
    title: "Quadro da sprint mais recente primeiro",
    body: "As atividades mais novas ficam no topo, com a data no cartão, ordem por pessoa e Minhas com as atividades de todos os projetos.",
    audience: ["member", "admin"],
    to: "/sprints",
    cta: "Abrir as Sprints",
  },
  {
    id: "2026-12-16-tela-do-gestor",
    date: "2026-12-16",
    title: "Tela do Gestor",
    body: "Um resumo da sprint da semana: planejado, andando, travado e entregue, com as horas de cada pessoa por dia.",
    audience: ["manager"],
    to: "/gestor",
    cta: "Abrir a tela",
  },
  {
    id: "2026-12-16-pedidos-do-gestor",
    date: "2026-12-16",
    title: "Pedidos do gestor com IA",
    body: "O gestor escreve o pedido do jeito dele ou envia uma planilha, Word ou PDF, e a IA transforma em atividades para quem monta a semana.",
    audience: ["manager"],
    to: "/gestor",
    cta: "Fazer um pedido",
  },
  {
    id: "2026-12-17-resumo-diario",
    date: "2026-12-17",
    title: "Resumo diário mais completo",
    body: "O resumo do dia traz só projetos ativos, todas as atividades em teste com o tempo de cada uma e o andamento do planning.",
    audience: ["admin"],
    to: "/configuracoes/disparos",
    cta: "Ver os Disparos",
  },
];

/** Os públicos de uma pessoa. O gestor puro só tem "manager"; quem dá suporte soma os dois. */
export function audiencesOf({ isAdmin, managerAccess }: TourProfile): NewsAudience[] {
  if (managerAccess === "manager") return ["manager"];
  const list: NewsAudience[] = ["member"];
  if (isAdmin) list.push("admin");
  if (managerAccess === "support") list.push("manager");
  return list;
}

/** As novidades que a pessoa pode abrir, da mais nova para a mais antiga, com o link certo. */
export function newsFor(profile: TourProfile, items: NewsItem[] = NEWS): NewsItem[] {
  const mine = audiencesOf(profile);
  const onlyManager = profile.managerAccess === "manager";
  return items
    .filter((n) => n.audience.some((a) => mine.includes(a)))
    .map((n) => (onlyManager && n.managerTo ? { ...n, to: n.managerTo } : n))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** As que ainda não foram vistas. A janela abre sozinha quando esta lista não está vazia. */
export function unseenNews(items: NewsItem[], seen: Iterable<string>): NewsItem[] {
  const set = new Set(seen);
  return items.filter((n) => !set.has(n.id));
}

// --- Já vistas -------------------------------------------------------------------------------

const localKey = (userId: string) => `sf-news-seen:${userId}`;

function readLocal(userId: string): string[] {
  try {
    const raw = localStorage.getItem(localKey(userId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeLocal(userId: string, ids: string[]) {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(Array.from(new Set([...readLocal(userId), ...ids]))));
  } catch {
    // Navegador sem espaço ou em modo privado: a janela só volta a abrir na próxima visita.
  }
}

/** As novidades que a pessoa já viu: as do banco somadas às guardadas neste navegador. */
export async function fetchSeenNews(userId: string): Promise<string[]> {
  const local = readLocal(userId);
  const { data, error } = await supabase.rpc("my_seen_news");
  if (error) {
    if (isMissingFunction(error)) return local;
    throw error;
  }
  return Array.from(new Set([...(data ?? []), ...local]));
}

/** Marca como vistas. Guarda no navegador sempre e no banco quando a migration já foi aplicada. */
export async function markNewsSeen(userId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  writeLocal(userId, ids);
  const { error } = await supabase.rpc("mark_news_seen", { _ids: ids });
  if (error && !isMissingFunction(error)) throw error;
}
