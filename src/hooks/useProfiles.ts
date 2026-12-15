import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  id: string;
  email: string | null;
  /** Apelido escolhido pela pessoa; null = usa o e-mail. */
  display_name?: string | null;
  /** URL pública da foto (bucket avatars); null = mostra as iniciais. */
  avatar_url?: string | null;
  /** false = conta desativada pelo Admin. */
  is_active?: boolean;
  /** false = não recebe reações na Semana do time; undefined = o banco ainda não tem reações. */
  reactions_enabled?: boolean;
}

/** Como a pessoa aparece no app: o apelido, ou o e-mail enquanto não escolheu um. */
export function profileLabel(p: Pick<Profile, "email" | "display_name"> | null | undefined, fallback = "Desconhecido") {
  return p?.display_name?.trim() || p?.email || fallback;
}

/** "Pedro Dutra" → "PD"; "pedro.dutra@x.com" → "PD"; "pedrosddutra@x.com" → "PE". */
export function profileInitials(label: string | null | undefined) {
  if (!label) return "?";
  const base = label.split("@")[0].trim();
  const words = base.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase() || "?";
}

export function useProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: async () => {
      // "*" e não a lista de colunas: se o banco ainda não tiver apelido/foto, a tela
      // continua funcionando, só sem eles.
      const { data, error } = await supabase.from("profiles").select("*");
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
    staleTime: 5 * 60_000,
  });
}

/** id → perfil completo (apelido, e-mail, foto). */
export function useProfileIndex() {
  const { data: profiles } = useProfiles();
  return useMemo(() => new Map<string, Profile>((profiles ?? []).map((p) => [p.id, p])), [profiles]);
}

/** id → nome para mostrar (apelido ou, sem apelido, o e-mail). */
export function useProfileMap() {
  const { data: profiles } = useProfiles();
  return useMemo(
    () => new Map<string, string>((profiles ?? []).map((p) => [p.id, profileLabel(p)])),
    [profiles]
  );
}
