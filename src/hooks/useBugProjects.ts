import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { usableProjects, type ProjectOption } from "@/lib/inbox";
import { activeProjects } from "@/lib/bugs";

/**
 * Projetos onde a pessoa pode registrar bug: só os ativos (no ar), dos que participa (Admin: todos),
 * sem os de apontamento. Concluídos e suspensos ficam de fora.
 */
export function useBugProjects() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { data: isAdmin = false } = useIsAdmin();
  const { data } = useQuery({
    queryKey: ["bug-projects", userId],
    enabled: !!userId,
    queryFn: async () => {
      const [projectsRes, membersRes] = await Promise.all([
        supabase.from("projects").select("id, name, user_id, project_type, status").order("name"),
        supabase.from("project_members").select("project_id").eq("user_id", userId!),
      ]);
      if (projectsRes.error) throw projectsRes.error;
      if (membersRes.error) throw membersRes.error;
      return { list: (projectsRes.data ?? []) as ProjectOption[], memberOf: new Set((membersRes.data ?? []).map((m) => m.project_id)) };
    },
  });
  return useMemo(
    () => activeProjects(usableProjects(data?.list ?? [], data?.memberOf ?? new Set(), userId, isAdmin)),
    [data, userId, isAdmin]
  );
}

