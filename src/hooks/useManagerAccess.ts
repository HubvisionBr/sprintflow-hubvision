import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { fetchManagerAccess } from "@/lib/manager";

/** "manager" = o gestor (só usa a tela dele); "support" = também vê a tela; null = não vê. */
export function useManagerAccess() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["manager-access", user?.id],
    queryFn: fetchManagerAccess,
    enabled: !!user,
    staleTime: 5 * 60_000,
    meta: { silent: true },
  });
}
