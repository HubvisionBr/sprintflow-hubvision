import { useRef } from "react";
import type { Profile } from "@/hooks/useProfiles";
import type { Racer } from "@/lib/season-race";
import { racerName, useSprites, type Sprites } from "./racers";
import { PIXEL, usePixelStage, type Draw } from "./usePixelStage";

const FLOOR = 190;
const ROW_FOOT = 304;
const STEPS = [
  { y: 146, side: "#c4471f", top: "#ee7a4d", medal: ["#ffc933", "#9a6a08"], name: "ouro" },
  { y: 160, side: "#a63a18", top: "#d0592f", medal: ["#cfd6de", "#78828e"], name: "prata" },
  { y: 170, side: "#8c3013", top: "#b34a24", medal: ["#d08a4a", "#7d4a1e"], name: "bronze" },
];
const CONFETTI = ["#ffc933", "#e2632f", "#ffffff", "#3fa37c"];

type Bit = { x: number; y: number; vx: number; vy: number; color: string };

/** Personagem parado, de frente, respirando. */
function drawFront(g: CanvasRenderingContext2D, art: Sprites, cx: number, foot: number, h: number, breath: number) {
  const { front, face } = art;
  const w = Math.round((front.width * h) / front.height);
  const left = Math.round(cx - w / 2);
  const cut = Math.round(front.height * 0.56);
  const dh = Math.round(h * 0.56);
  g.drawImage(front, 0, cut, front.width, front.height - cut, left, foot - h + dh, w, h - dh);
  g.drawImage(front, 0, 0, front.width, cut, left, foot - h + breath, w, dh);
  const side = Math.round(h * 0.34);
  if (face) g.drawImage(face, Math.round(cx - side / 2), Math.round(foot - h * 0.95 + breath), side, side);
}

function drawMedal(g: CanvasRenderingContext2D, x: number, y: number, [light, dark]: string[]) {
  g.fillStyle = "#c8321a";
  for (let i = 0; i < 8; i++) {
    g.fillRect(x - 8 + i, y - 8 + i, 2, 2);
    g.fillRect(x + 7 - i, y - 8 + i, 2, 2);
  }
  g.fillStyle = dark;
  g.fillRect(x - 4, y, 9, 11);
  g.fillRect(x - 5, y + 1, 11, 9);
  g.fillStyle = light;
  g.fillRect(x - 3, y + 1, 7, 9);
  g.fillRect(x - 4, y + 2, 9, 7);
  g.fillStyle = "rgba(255,255,255,.6)";
  g.fillRect(x - 2, y + 3, 2, 3);
}

/**
 * Pódio com os personagens de frente. Durante o mês é a parcial; com `closed`, o mês fechou:
 * os três primeiros recebem as medalhas e os outros aplaudem embaixo.
 */
export function Podium({
  racers,
  closed,
  profileOf,
}: {
  racers: Racer[];
  closed: boolean;
  profileOf: (id: string) => Profile | undefined;
}) {
  const sprites = useSprites(
    racers.map((r) => r.id),
    profileOf
  );
  const bits = useRef<Bit[]>([]);
  const winners = racers.slice(0, 3);
  const others = racers.slice(3);
  const height = others.length ? 328 : 216;

  const stepX = (i: number, W: number) => W / 2 + [0, -1, 1][i] * Math.min(86, W * 0.31);
  const rowX = (i: number, W: number) =>
    W / 2 + (i - (others.length - 1) / 2) * Math.min(96, (W - 16) / others.length);

  const draw: Draw = (g, W, time, calm) => {
    g.fillStyle = "#232a3a";
    g.fillRect(0, 0, W, height);
    for (let i = 0; i < 60; i++) {
      if (!calm && Math.sin(time / 500 + i) < -0.5) continue;
      const a = Math.abs(Math.sin(i * 127.1) * 43758.5) % 1;
      const b = Math.abs(Math.sin(i * 311.7) * 43758.5) % 1;
      g.fillStyle = a > 0.8 ? "#ffc933" : "#4a556e";
      g.fillRect(Math.floor(a * W), Math.floor(b * 150), 1, 1);
    }
    g.fillStyle = "#2d3650";
    winners.forEach((_, i) => {
      const x = stepX(i, W);
      g.beginPath();
      g.moveTo(x - 8, 0);
      g.lineTo(x + 8, 0);
      g.lineTo(x + 34, FLOOR);
      g.lineTo(x - 34, FLOOR);
      g.fill();
    });
    g.fillStyle = "#3b4560";
    g.fillRect(0, FLOOR - 6, W, height);
    g.fillStyle = "#47526f";
    g.fillRect(0, FLOOR - 6, W, 2);

    const half = Math.round(Math.min(37, W * 0.14));
    for (let i = winners.length - 1; i >= 0; i--) {
      const { y, side, top, medal } = STEPS[i];
      const x = Math.round(stepX(i, W));
      g.fillStyle = side;
      g.fillRect(x - half, y, half * 2, FLOOR - y);
      g.fillStyle = top;
      g.fillRect(x - half, y, half * 2, 4);
      g.fillStyle = "#ffffff";
      g.font = "700 14px 'Hanken Grotesk', sans-serif";
      g.textAlign = "center";
      g.fillText(String(winners[i].rank), x, y + 17);
      const art = sprites.get(winners[i].id);
      if (!art) continue;
      drawFront(g, art, x, y + 3, 124, !calm && Math.sin(time / 480 + i) > 0 ? 1 : 0);
      if (closed) drawMedal(g, x, y - 75, medal);
    }

    others.forEach((r, i) => {
      const art = sprites.get(r.id);
      if (!art) return;
      const x = Math.round(rowX(i, W));
      g.fillStyle = "rgba(20,24,36,.35)";
      g.fillRect(x - 18, ROW_FOOT - 3, 36, 4);
      if (!closed) {
        drawFront(g, art, x, ROW_FOOT, 100, !calm && Math.sin(time / 480 + i * 2) > 0 ? 1 : 0);
        return;
      }
      const f = calm ? 2 : Math.floor(time / 110 + i * 1.7) % 4;
      g.drawImage(art.clap, f * 84, 0, 84, 120, x - 35, ROW_FOOT - 98, 70, 100);
      if (art.face) g.drawImage(art.face, x - 17, ROW_FOOT - 94 - [0, 1, 2, 1][f], 34, 34);
    });

    if (!closed || calm) return;
    if (bits.current.length < 110 && Math.random() < 0.6)
      bits.current.push({
        x: Math.random() * W,
        y: -3,
        vx: Math.random() * 0.5 - 0.25,
        vy: 0.5 + Math.random() * 0.6,
        color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
      });
    bits.current = bits.current.filter((b) => b.y < height);
    for (const b of bits.current) {
      b.x += b.vx;
      b.y += b.vy;
      g.fillStyle = b.color;
      g.fillRect(Math.floor(b.x), Math.floor(b.y), 2, 2);
    }
  };

  const { boxRef, canvasRef, canvasStyle, width } = usePixelStage(() => height, draw);
  const label = (r: Racer, x: number, y: number, room: number, medal?: string) => (
    <li
      key={r.id}
      style={{ left: x * PIXEL, top: y * PIXEL, width: room * PIXEL }}
      className="absolute -translate-x-1/2 text-center text-xs leading-tight text-white"
    >
      <span className="block truncate font-semibold">{racerName(profileOf(r.id))}</span>
      <span className="block tabular-nums text-white/75">{r.points} pontos</span>
      {medal && <span className="sr-only">Medalha de {medal}</span>}
    </li>
  );

  return (
    <div ref={boxRef} className="relative overflow-hidden rounded-xl" style={{ height: height * PIXEL }}>
      <canvas ref={canvasRef} style={canvasStyle} className="block max-w-none" aria-hidden="true" />
      {width > 0 && (
        <ol aria-label={closed ? "Pódio final" : "Pódio parcial"}>
          {winners.map((r, i) =>
            label(r, stepX(i, width), FLOOR + 2, Math.min(84, width * 0.3), closed ? STEPS[i].name : undefined)
          )}
          {others.map((r, i) => label(r, rowX(i, width), ROW_FOOT + 5, Math.min(92, (width - 16) / others.length)))}
        </ol>
      )}
    </div>
  );
}
