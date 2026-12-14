import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/** A pessoa logada é QA (profiles.is_qa)? Só Admin ou QA aprovam o que está em Testando. */
export function useIsQa() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["is-qa", user?.id],
    queryFn: async () => {
      if (!user) return false;
      const { data, error } = await supabase.from("profiles").select("is_qa").eq("id", user.id).maybeSingle();
      if (error) return false;
      return !!data?.is_qa;
    },
    enabled: !!user,
    meta: { silent: true },
  });
}

export const QA_ONLY_MESSAGE = "Quem aprova é o QA. Acompanhe no card Teste.";
