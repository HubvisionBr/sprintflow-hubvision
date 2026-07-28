import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  id: string;
  email: string | null;
}

export function useProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: async () => {
      // Seleciona só o necessário — evita trafegar colunas extras do perfil.
      const { data, error } = await supabase.from("profiles").select("id, email");
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
    staleTime: 5 * 60_000,
  });
}

export function useProfileMap() {
  const { data: profiles } = useProfiles();
  return useMemo(
    () => new Map<string, string>((profiles ?? []).map((p) => [p.id, p.email ?? "Desconhecido"])),
    [profiles]
  );
}
