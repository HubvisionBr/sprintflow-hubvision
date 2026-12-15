import { useEffect, useState } from "react";
import { profileInitials, profileLabel, type Profile } from "@/hooks/useProfiles";
import { shortName } from "@/lib/trophy-data";

/**
 * Personagens da corrida, em public/corrida: <nome>-corrida.png (8 quadros de 64×70),
 * <nome>-palmas.png (4 quadros de 84×120) e <nome>-frente.png (parado, de frente).
 * A chave é o começo do e-mail. Quem não está aqui corre com o boneco padrão e a própria foto.
 */
const CHARACTERS: Record<string, { file: string; name: string }> = {
  jeanricardo147: { file: "jean", name: "Jean Ricardo" },
  caua: { file: "caua", name: "Cauã Santana" },
  pedrolimab26: { file: "lima", name: "Pedro Lima" },
  lucassivini01: { file: "sivini", name: "Lucas Sivini" },
  pedrosddutra: { file: "calazans", name: "Pedro Calazans" },
};

const characterOf = (p: Profile | undefined) => CHARACTERS[(p?.email ?? "").split("@")[0].toLowerCase()];

export const racerName = (p: Profile | undefined) =>
  p?.display_name?.trim() || characterOf(p)?.name || shortName(profileLabel(p, ""));

export type Sprites = {
  run: HTMLImageElement;
  clap: HTMLImageElement;
  front: HTMLImageElement;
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

/** Rosto do boneco padrão: a foto (ou as iniciais) num círculo, em poucos pixels. */
async function faceOf(p: Profile | undefined) {
  const size = 40;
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
  g.arc(half, half, half - 2, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = "#e8ecf1";
  g.fillRect(0, 0, size, size);
  const photo = p?.avatar_url ? await load(p.avatar_url).catch(() => null) : null;
  if (photo) {
    const side = Math.min(photo.width, photo.height);
    g.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, size, size);
  } else {
    g.fillStyle = "#2b3d4f";
    g.font = "700 18px 'Hanken Grotesk', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(profileInitials(profileLabel(p, "")), half, half + 1);
  }
  return c;
}

const cache = new Map<string, Promise<Sprites>>();

function spritesOf(p: Profile | undefined): Promise<Sprites> {
  const character = characterOf(p);
  const key = character?.file ?? `${p?.id}:${p?.avatar_url ?? ""}`;
  let hit = cache.get(key);
  if (!hit) {
    const base = `${import.meta.env.BASE_URL}corrida/${character?.file ?? "padrao"}`;
    hit = Promise.all([
      load(`${base}-corrida.png`),
      load(`${base}-palmas.png`),
      load(`${base}-frente.png`),
      character ? null : faceOf(p),
    ]).then(([run, clap, front, face]) => ({ run, clap, front, face }));
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

/** Imagens de cada corredor; vai preenchendo conforme carregam. */
export function useSprites(ids: string[], profileOf: (id: string) => Profile | undefined) {
  const [sprites, setSprites] = useState<Map<string, Sprites>>(new Map());
  const key = ids.map((id) => `${id}:${profileOf(id)?.avatar_url ?? ""}`).join("|");
  useEffect(() => {
    let alive = true;
    ids.forEach((id) =>
      spritesOf(profileOf(id))
        .then((s) => alive && setSprites((cur) => new Map(cur).set(id, s)))
        .catch(() => undefined)
    );
    return () => {
      alive = false;
    };
    // a chave resume quem corre e a foto de cada um
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return sprites;
}
