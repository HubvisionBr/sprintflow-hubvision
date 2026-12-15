import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ProjectSummary = { id: string; name: string; user_id?: string; task_prefix?: string | null; is_shared?: boolean };

/**
 * Projeto aberto, com uma única consulta compartilhada por todas as telas
 * (Sprints, quadro, Roadmap, diário). Antes cada tela buscava campos diferentes
 * sob a mesma chave de cache, então ao trocar de tela o nome ou o dono podiam vir
 * faltando. Enquanto a consulta não responde, aproveita o que as listas de
 * projetos já carregaram — o nome aparece de imediato.
 */
export function useProject(projectId: string | null | undefined) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ["project", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .eq("id", projectId!)
        .single();
      if (error) throw error;
      return data as ProjectSummary;
    },
    placeholderData: () => {
      for (const key of [["projects"], ["project-picker"]]) {
        const list = queryClient.getQueryData<ProjectSummary[]>(key);
        const found = list?.find((p) => p.id === projectId);
        if (found) return { id: found.id, name: found.name, user_id: found.user_id, is_shared: found.is_shared };
      }
      return undefined;
    },
  });
}
