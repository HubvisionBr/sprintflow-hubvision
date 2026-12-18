import { useQuery } from "@tanstack/react-query";
import { fetchClockMinutes } from "@/lib/task-clock";

/** O total do relógio de uma atividade. Fica quieto se o banco ainda não tem a migration. */
export function useClockMinutes(taskId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["task-clock-minutes", taskId],
    queryFn: () => fetchClockMinutes(taskId!),
    enabled: !!taskId && enabled,
    staleTime: 30_000,
    retry: false,
    meta: { silent: true },
  });
}
