import { supabase } from "@/integrations/supabase/client";
import { isMissingFunction } from "@/lib/plan-origin";

/** Uma atividade em Fazendo e o tempo dela pelo relógio (migration 20270112000000_relogio_ao_vivo). */
export type LiveClock = {
  id: string;
  title: string;
  task_number: number | null;
  task_prefix: string | null;
  project_id: string | null;
  project_name: string;
  plan_origin: string | null;
  user_id: string;
  name: string;
  avatar_url: string | null;
  /** Contando desde; null = parado. */
  running_since: string | null;
  /** Minutos que o relógio contou dentro do expediente, até agora. */
  minutes: number;
};

/** `everyone` só vale para o gestor e os Admins; os demais recebem as próprias. null = banco sem a migration. */
export async function fetchLiveClocks(everyone: boolean): Promise<LiveClock[] | null> {
  const { data, error } = await supabase.rpc("live_clocks", { _everyone: everyone });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return (data as unknown as LiveClock[] | null) ?? [];
}

export type LivePerson = Pick<LiveClock, "name" | "avatar_url"> & { id: string; running: LiveClock[]; stopped: LiveClock[] };

/** Por pessoa: quem está com o relógio contando vem primeiro; dentro, a que começou por último. */
export function liveByPerson(clocks: LiveClock[]): LivePerson[] {
  const people = new Map<string, LivePerson>();
  for (const c of clocks) {
    const p = people.get(c.user_id) ?? { id: c.user_id, name: c.name, avatar_url: c.avatar_url, running: [], stopped: [] };
    (c.running_since ? p.running : p.stopped).push(c);
    people.set(c.user_id, p);
  }
  for (const p of people.values()) {
    p.running.sort((a, b) => new Date(b.running_since!).getTime() - new Date(a.running_since!).getTime());
    p.stopped.sort((a, b) => b.minutes - a.minutes);
  }
  return [...people.values()].sort(
    (a, b) => Number(b.running.length > 0) - Number(a.running.length > 0) || a.name.localeCompare(b.name, "pt-BR")
  );
}
