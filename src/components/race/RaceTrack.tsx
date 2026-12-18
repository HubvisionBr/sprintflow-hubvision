import { useEffect, useRef } from "react";
import type { Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import type { Racer } from "@/lib/season-race";
import { racerName, useSprites } from "./racers";
import { usePixelStage, type Draw } from "./usePixelStage";

/** A pista usa pontos pequenos para ocupar metade da altura: 6 corredores cabem em 300 pixels. */
const TRACK_PIXEL = 1;
const TOP = 58;
/** No celular sobra pouca largura: raias mais altas, para um não cobrir o outro. */
const isNarrow = (width: number) => width > 0 && width < 520;
const laneOf = (width: number) => (isNarrow(width) ? 50 : 35);

/** Número "sorteado", mas sempre igual para o mesmo lugar do cenário. */
const noise = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
  return v - Math.floor(v);
};

/** Onde cada um estava na última visita: a corrida recomeça dali e mostra o avanço desde então. */
const storageKey = (season: string) => `sprintflow:corrida:${season}`;
function lastSeen(season: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(season)) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/**
 * Pista da temporada, vista de cima. Todo mundo corre o tempo inteiro, mas a posição na pista
 * vem só dos pontos: quando uma entrega é concluída, o personagem avança sozinho.
 */
export function RaceTrack({
  racers,
  season,
  userId,
  profileOf,
  onPick,
}: {
  racers: Racer[];
  /** Mês da corrida ("2026-12"). */
  season: string;
  userId: string | undefined;
  profileOf: (id: string) => Profile | undefined;
  onPick: (id: string) => void;
}) {
  const sprites = useSprites(
    racers.map((r) => r.id),
    profileOf,
  );

  // Raia fixa: numa ultrapassagem muda a posição, não a raia.
  const lanes = useRef<string[]>([]);
  const byId = new Map(racers.map((r) => [r.id, r]));
  lanes.current = [
    ...lanes.current.filter((id) => byId.has(id)),
    ...racers.map((r) => r.id).filter((id) => !lanes.current.includes(id)),
  ];
  const order = lanes.current.map((id) => byId.get(id)!);

  const seen = useRef<Record<string, number>>();
  seen.current ??= lastSeen(season);
  const shown = useRef(new Map<string, number>());
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(season), JSON.stringify(Object.fromEntries(racers.map((r) => [r.id, r.points]))));
    } catch {
      // sem armazenamento, a corrida só não lembra a última posição
    }
  }, [racers, season]);

  const best = racers[0]?.points ?? 0;
  const heightFor = (width: number) => TOP + laneOf(width) * order.length + 31;

  const draw: Draw = (g, W, time, calm) => {
    const s = calm ? 0 : time * 0.085;
    const LANE = laneOf(W);
    const trackHeight = LANE * order.length;
    const bottom = TOP + trackHeight;
    g.fillStyle = "#4c9a55";
    g.fillRect(0, 0, W, heightFor(W));

    // Arquibancada
    g.fillStyle = "#2f3646";
    g.fillRect(0, 0, W, 26);
    const crowd = s * 0.35;
    for (let r = 0; r < 3; r++)
      for (let i = -1; i < W / 8 + 2; i++) {
        const h = noise(i + Math.floor(crowd / 8), r);
        const x = Math.floor(i * 8 - (crowd % 8));
        const jump = !calm && Math.sin(time / 170 + h * 20) > 0.55 ? 1 : 0;
        g.fillStyle = ["#e2632f", "#f2efe9", "#5a7fb5", "#d9a63c", "#7c8698"][Math.floor(h * 5)];
        g.fillRect(x, 3 + r * 8 - jump, 5, 5);
        g.fillStyle = h > 0.5 ? "#c9824f" : "#8a5535";
        g.fillRect(x + 1, 1 + r * 8 - jump, 3, 3);
      }
    g.fillStyle = "#e9e5de";
    g.fillRect(0, 26, W, 9);
    g.fillStyle = "#c8421a";
    g.font = "700 8px 'Hanken Grotesk', sans-serif";
    for (let i = -1; i < W / 110 + 2; i++) g.fillText("SPRINTFLOW", Math.floor(i * 110 - (s % 110) + 20), 33);

    // Grama e pista
    g.fillStyle = "#3d8447";
    for (let i = 0; i < W / 26 + 2; i++) {
      g.fillRect(Math.floor(i * 26 - (s % 26)), 43, 13, 7);
      g.fillRect(Math.floor(i * 26 - 13 - (s % 26)), bottom + 9, 13, 7);
    }
    g.fillStyle = "#c4583a";
    g.fillRect(0, TOP, W, trackHeight);
    for (let r = 0; r < trackHeight / 5; r++)
      for (let i = -1; i < W / 14 + 2; i++) {
        const h = noise(i + Math.floor(s / 14), r + 9);
        if (h <= 0.45) continue;
        g.fillStyle = h > 0.72 ? "#b54c30" : "#d06a4a";
        g.fillRect(Math.floor(i * 14 - (s % 14) + h * 9), TOP + r * 5 + Math.floor(h * 4), h > 0.8 ? 4 : 2, 1);
      }
    for (let l = 0; l <= order.length; l++) {
      g.fillStyle = "#f4ece4";
      g.fillRect(0, TOP + l * LANE - (l === order.length ? 1 : 0), W, 1);
      if (l === order.length) break;
      g.fillStyle = "#e3a58f";
      for (let i = -1; i < W / 90 + 2; i++) g.fillRect(Math.floor(i * 90 - (s % 90)), TOP + l * LANE + 16, 16, 1);
    }
    for (let y = 0; y < trackHeight; y += 5)
      for (let k = 0; k < 3; k++) {
        g.fillStyle = (y / 5 + k) % 2 ? "#ffffff" : "#1c1e26";
        g.fillRect(W - 34 + k * 5, TOP + y, 5, 5);
      }

    // Corredores
    // Espaço das etiquetas com nome e pontos, à esquerda.
    const start = isNarrow(W) ? 134 : 208;
    const place = (points: number) => start + ((W - start - 46) * points) / Math.max(200, best * 1.2);
    order.forEach((r, i) => {
      const goal = r.points;
      const from = shown.current.get(r.id) ?? Math.min(seen.current?.[r.id] ?? goal, goal);
      const gap = goal - from;
      const step = Math.max(0.15, Math.abs(gap) * 0.012);
      const now = calm || Math.abs(gap) <= step ? goal : from + Math.sign(gap) * step;
      shown.current.set(r.id, now);
      const sprinting = Math.abs(goal - now) > 1;
      const x = Math.round(place(now));
      const foot = TOP + (i + 1) * LANE - 5;

      g.fillStyle = "rgba(60,18,10,.35)";
      g.fillRect(x - 13, foot - 1, 24, 3);
      g.fillRect(x - 10, foot - 2, 18, 5);
      const puffs = calm ? 0 : sprinting ? 6 : 3;
      for (let d = 0; d < puffs; d++) {
        const age = (time / 420 + d / 3 + i * 0.3) % 1;
        const size = age > 0.5 ? 2 : 3;
        g.fillStyle = `rgba(244,214,196,${(1 - age) * 0.8})`;
        g.fillRect(Math.floor(x - 12 - age * 24), Math.floor(foot - 2 - age * 7 + (d % 2) * 2), size, size);
      }

      const art = sprites.get(r.id);
      const f = calm ? 2 : Math.floor(time / (sprinting ? 48 : 80) + i * 2.6) % 8;
      if (art) {
        const pad = art.runPad ?? 0;
        g.drawImage(art.run, f * 256, 0, 256, 280 + pad, x - 32, foot - 66 - pad / 4, 64, 70 + pad / 4);
        if (art.face) {
          const bob = -Math.abs(Math.cos((f / 8) * Math.PI * 2)) * 2.4;
          g.drawImage(art.face, x - 11, Math.round(foot - 57 + bob), 26, 26);
        }
      }
      if (r.rank === 1) {
        const y = foot - 70 - (calm ? 0 : Math.round(Math.sin(time / 200)));
        g.fillStyle = "#7a4a05";
        g.fillRect(x - 5, y - 6, 13, 8);
        g.fillStyle = "#ffc933";
        g.fillRect(x - 4, y - 1, 11, 2);
        [0, 4, 8].forEach((k) => g.fillRect(x - 4 + k, y - 5, 3, 4));
      }
    });
  };

  const { boxRef, canvasRef, canvasStyle, width, height } = usePixelStage(heightFor, draw, TRACK_PIXEL);
  const narrow = isNarrow(width);
  const lane = laneOf(width);

  return (
    <div ref={boxRef} className="relative overflow-hidden rounded-xl" style={{ height: height * TRACK_PIXEL }}>
      <canvas ref={canvasRef} style={canvasStyle} className="block max-w-none" aria-hidden="true" />
      <ul aria-label="Posições na corrida">
        {order.map((r, i) => {
          const name = racerName(profileOf(r.id));
          return (
            <li
              key={r.id}
              style={{ top: (TOP + i * lane + lane / 2) * TRACK_PIXEL }}
              className="absolute left-1.5 -translate-y-1/2"
            >
              <button
                type="button"
                onClick={() => onPick(r.id)}
                title={`Ver de onde vieram os pontos de ${name}`}
                className={cn(
                  "flex items-center gap-1 rounded-md py-0.5 font-semibold tabular-nums text-white transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
                  r.id === userId ? "bg-[hsl(13_83%_45%)]" : "bg-black/75",
                  narrow ? "max-w-[6.5rem] px-1.5 text-[11px]" : "max-w-[11rem] px-2 text-xs",
                )}
              >
                <span>{r.rank}º</span>
                <span className="truncate">{name}</span>
                <span className="shrink-0">· {r.points}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
