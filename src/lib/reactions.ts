import { supabase } from "@/integrations/supabase/client";

/**
 * Reações da Semana do time: um colega manda um emoji para o outro, que vê a animação em tela
 * cheia quando abre o painel. Elogio aparece para todos; cobrança e zoeira, só para quem recebe
 * (quem garante isso é o banco, em team_reactions_summary).
 */
export type ReactionKey =
  | "clap"
  | "fire"
  | "rocket"
  | "trophy"
  | "angry"
  | "clock"
  | "eyes"
  | "turtle"
  | "laugh"
  | "tomato"
  | "sleep"
  | "clown";

/** Jeito de o emoji atravessar a tela. */
export type Motion = "rise" | "rain" | "shake" | "pop" | "walk";

export type Reaction = { key: ReactionKey; emoji: string; label: string; motion: Motion };

export const reactionGroups: { label: string; isPublic: boolean; items: Reaction[] }[] = [
  {
    label: "Mandou bem",
    isPublic: true,
    items: [
      { key: "clap", emoji: "👏", label: "Palmas", motion: "rise" },
      { key: "fire", emoji: "🔥", label: "Pegando fogo", motion: "rise" },
      { key: "rocket", emoji: "🚀", label: "Foguete", motion: "rise" },
      { key: "trophy", emoji: "🏆", label: "Campeão", motion: "rain" },
    ],
  },
  {
    label: "Cobrança",
    isPublic: false,
    items: [
      { key: "angry", emoji: "😡", label: "Cadê?", motion: "shake" },
      { key: "clock", emoji: "⏰", label: "Olha a hora", motion: "shake" },
      { key: "eyes", emoji: "👀", label: "De olho", motion: "pop" },
      { key: "turtle", emoji: "🐢", label: "Tartaruga", motion: "walk" },
    ],
  },
  {
    label: "Zoeira",
    isPublic: false,
    items: [
      { key: "laugh", emoji: "😂", label: "Rindo", motion: "rain" },
      { key: "tomato", emoji: "🍅", label: "Tomatada", motion: "pop" },
      { key: "sleep", emoji: "💤", label: "Dormiu?", motion: "rise" },
      { key: "clown", emoji: "🤡", label: "Palhaço", motion: "rain" },
    ],
  },
];

const byKey = new Map(reactionGroups.flatMap((g) => g.items).map((r) => [r.key as string, r]));
export const reactionOf = (key: string): Reaction | undefined => byKey.get(key);

/** Quantas reações cabem por dia para cada colega (o banco também confere). */
export const DAILY_LIMIT = 5;

export type ReceivedReaction = {
  id: string;
  reaction: string;
  created_at: string;
  sender_id: string;
  sender_name: string;
};

export type ReactionsSummary = {
  praise: { receiver_id: string; reaction: string; count: number; from: string[] }[];
  /** Quem não recebe: desligou em Meu perfil ou está com a conta desativada. */
  off: string[];
  sent_today: Record<string, number>;
};

export async function fetchUnseenReactions(): Promise<ReceivedReaction[]> {
  const { data, error } = await supabase.rpc("my_unseen_reactions");
  if (error) throw error;
  return (data as unknown as ReceivedReaction[] | null) ?? [];
}

export async function markReactionsSeen(ids: string[]) {
  const { error } = await supabase.rpc("mark_reactions_seen", { _ids: ids });
  if (error) throw error;
}

export async function sendReaction(to: string, reaction: ReactionKey) {
  const { error } = await supabase.rpc("send_reaction", { _to: to, _reaction: reaction });
  if (error) throw error;
}

export async function fetchReactionsSummary(from: string, to: string): Promise<ReactionsSummary> {
  const { data, error } = await supabase.rpc("team_reactions_summary", { _from: from, _to: to });
  if (error) throw error;
  const d = (data ?? {}) as Partial<ReactionsSummary>;
  return { praise: d.praise ?? [], off: d.off ?? [], sent_today: d.sent_today ?? {} };
}

/** "Pedro", "Pedro e Bia", "Pedro, Bia e mais 2". */
export function joinNames(names: string[]) {
  const unique = [...new Set(names)];
  if (unique.length <= 1) return unique[0] ?? "";
  if (unique.length === 2) return `${unique[0]} e ${unique[1]}`;
  return `${unique[0]}, ${unique[1]} e mais ${unique.length - 2}`;
}

/** Várias reações viram uma animação só. */
export type Show = { reactions: Reaction[]; caption: string };

/** Emojis diferentes que cabem numa animação. */
const MAX_IN_SHOW = 4;

export function buildShow(received: ReceivedReaction[]): Show | null {
  const known = received.filter((r) => reactionOf(r.reaction));
  if (!known.length) return null;
  const reactions = [...new Set(known.map((r) => r.reaction))].slice(-MAX_IN_SHOW).map((k) => reactionOf(k)!);
  const names = known.map((r) => r.sender_name);
  const verb = new Set(names).size > 1 ? "mandaram" : "mandou";
  const what = known.length === 1 ? `: ${reactions[0].label}` : ` ${known.length} reações`;
  return { reactions, caption: `${joinNames(names)} te ${verb}${what}` };
}
