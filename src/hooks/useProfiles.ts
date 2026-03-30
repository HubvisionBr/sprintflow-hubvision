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
      const { data, error } = await supabase.from("profiles").select("*");
      if (error) throw error;
      return data as Profile[];
    },
  });
}

export function useProfileMap() {
  const { data: profiles = [] } = useProfiles();
  const map = new Map<string, string>();
  profiles.forEach((p) => {
    map.set(p.id, p.email ?? "Desconhecido");
  });
  return map;
}
