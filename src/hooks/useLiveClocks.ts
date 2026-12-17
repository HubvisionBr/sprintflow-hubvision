import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { fetchLiveClocks } from "@/lib/live-clock";

/** Os relógios das atividades em Fazendo, atualizados sozinhos. `everyone`: gestor e Admins. */
export function useLiveClocks(everyone = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["task-clock", "live", user?.id, everyone],
    queryFn: () => fetchLiveClocks(everyone),
    enabled: !!user,
    refetchInterval: 30_000,
    meta: { silent: true },
  });
}

/** Para os cartões: o relógio de cada atividade que a pessoa pode ver (as suas; Admin e gestor, todas). */
export function useClockById() {
  const { data } = useLiveClocks(true);
  return useMemo(() => new Map((data ?? []).map((c) => [c.id, c])), [data]);
}
