import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { dressHead, drawFrontBody, drawRunStrip, RUN_PAD, SKINS } from "./skins";
import { profileInitials, profileLabel, type Profile } from "@/hooks/useProfiles";
import { shortName } from "@/lib/trophy-data";

/**
 * Personagens da corrida, em public/corrida: <nome>-corrida.webp (8 quadros de 256×280) e
 * <nome>-frente.webp (parado, de frente, cerca de 680 de altura), recortados das artes originais.
 * A chave é o começo do e-mail. Quem não está aqui corre com o boneco padrão e a própria foto.
 */
const CHARACTERS: Record<string, { file: string; name: string; skin: string; head: number }> = {
  jeanricardo147: { file: "jean", name: "Jean Ricardo", skin: "#dc7430", head: 27 },
  caua: { file: "caua", name: "Cauã Santana", skin: "#e07a35", head: 27 },
  pedrolimab26: { file: "lima", name: "Pedro Lima", skin: "#f3a55c", head: 27 },
  lucassivini01: { file: "sivini", name: "Lucas Sivini", skin: "#f4a570", head: 27 },
  pedrosddutra: { file: "calazans", name: "Pedro Calazans", skin: "#ee7226", head: 31 },
};
/** Pele do boneco padrão (quem ainda não tem arte). */
const DEFAULT_SKIN = "#d99a6c";

const characterOf = (p: Profile | undefined) => CHARACTERS[(p?.email ?? "").split("@")[0].toLowerCase()];

export const racerName = (p: Profile | undefined) =>
  p?.display_name?.trim() || characterOf(p)?.name || shortName(profileLabel(p, ""));

type Art = HTMLImageElement | HTMLCanvasElement;

export type Sprites = {
  run: Art;
  front: Art;
  /** Folga em cima (pixels da arte) para o chapéu das skins: o boneco mantém o tamanho. */
  frontPad?: number;
  runPad?: number;
  /** Só no boneco padrão, que vem sem rosto. */
  face: HTMLCanvasElement | null;
};

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/** Rosto do boneco padrão: a foto (ou as iniciais) num círculo. */
async function faceOf(p: Profile | undefined) {
  const size = 160;
  const half = size / 2;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#0e0c10";
  g.beginPath();
  g.arc(half, half, half, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(half, half, half - 7, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = "#e8ecf1";
  g.fillRect(0, 0, size, size);
  const photo = p?.avatar_url ? await load(p.avatar_url).catch(() => null) : null;
  if (photo) {
    const side = Math.min(photo.width, photo.height);
    g.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, size, size);
  } else {
    g.fillStyle = "#2b3d4f";
    g.font = "700 72px 'Hanken Grotesk', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(profileInitials(profileLabel(p, "")), half, half + 4);
  }
  return c;
}

const cache = new Map<string, Promise<Sprites>>();

/** Boneco vestido com a skin: rosto da pessoa (ou a foto, no boneco padrão) e a roupa nova. */
async function skinned(p: Profile | undefined, skinId: string): Promise<Sprites> {
  const outfit = SKINS[skinId]?.outfit;
  if (!outfit) throw new Error("skin desconhecida");
  const character = characterOf(p);
  const base = `${import.meta.env.BASE_URL}corrida/${character?.file ?? "padrao"}`;
  const [head, hair] = character
    ? await Promise.all([load(`${base}-cabeca.webp`), load(`${base}-cabelo.webp`).catch(() => null)])
    : [await faceOf(p), null];
  if (!head) throw new Error("sem rosto");
  const dressed = dressHead(head, hair, outfit, character?.skin ?? DEFAULT_SKIN);
  const units = character?.head ?? 26;
  const skin = character?.skin ?? DEFAULT_SKIN;
  const front = drawFrontBody(skin, outfit, dressed, (units * 46) / 27);
  return {
    run: drawRunStrip(skin, outfit, dressed, units),
    front: front.canvas,
    frontPad: front.pad,
    runPad: RUN_PAD,
    face: null,
  };
}

export function spritesOf(p: Profile | undefined, skinId?: string | null): Promise<Sprites> {
  const character = characterOf(p);
  const who = character?.file ?? `${p?.id}:${p?.avatar_url ?? ""}`;
  const key = skinId && SKINS[skinId] ? `${who}|${skinId}` : who;
  let hit = cache.get(key);
  if (!hit) {
    const base = `${import.meta.env.BASE_URL}corrida/${character?.file ?? "padrao"}`;
    hit =
      key !== who
        ? skinned(p, skinId!)
        : Promise.all([load(`${base}-corrida.webp`), load(`${base}-frente.webp`), character ? null : faceOf(p)]).then(
            ([run, front, face]) => ({ run, front, face }),
          );
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

/** Skin que cada pessoa está usando. Sem a tabela no banco (migration não aplicada), ninguém usa. */
export function useEquippedSkins() {
  const { data } = useQuery({
    queryKey: ["skin-equipped"],
    queryFn: async () => {
      const { data, error } = await supabase.from("skin_equipped" as never).select("user_id, skin_id");
      if (error) return new Map<string, string>();
      return new Map(
        ((data ?? []) as { user_id: string; skin_id: string | null }[])
          .filter((r) => r.skin_id)
          .map((r) => [r.user_id, r.skin_id as string]),
      );
    },
    staleTime: 60_000,
  });
  return data ?? new Map<string, string>();
}

/** Imagens de cada corredor, já com a skin de cada um; vai preenchendo conforme carregam. */
export function useSprites(ids: string[], profileOf: (id: string) => Profile | undefined) {
  const skins = useEquippedSkins();
  const [sprites, setSprites] = useState<Map<string, Sprites>>(new Map());
  const key = ids.map((id) => `${id}:${profileOf(id)?.avatar_url ?? ""}:${skins.get(id) ?? ""}`).join("|");
  useEffect(() => {
    let alive = true;
    ids.forEach((id) =>
      spritesOf(profileOf(id), skins.get(id))
        .then((s) => alive && setSprites((cur) => new Map(cur).set(id, s)))
        .catch(() => undefined),
    );
    return () => {
      alive = false;
    };
    // a chave resume quem corre e a foto de cada um
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return sprites;
}
