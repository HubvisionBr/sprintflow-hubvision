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

/** Personagem de frente, respirando: `breath` estica um pouco o corpo, com os pés no lugar. */
function drawFront(g: CanvasRenderingContext2D, art: Sprites, cx: number, foot: number, h: number, breath: number) {
  const { front, face } = art;
  // A folga de cima (chapéu da skin) fica fora da altura do boneco: todos do mesmo tamanho.
  const k = h / (front.height - (art.frontPad ?? 0));
  const w = front.width * k;
  const tall = front.height * k + breath;
  g.drawImage(front, cx - w / 2, foot - tall, w, tall);
  const side = h * 0.34;
  if (face) g.drawImage(face, cx - side / 2, foot - h * 0.95 - breath, side, side);
}

/** Respiração suave, de 0 a 1 ponto. */
const breathing = (time: number, phase: number, calm: boolean) => (calm ? 0 : 0.5 + Math.sin(time / 520 + phase) / 2);

function drawMedal(g: CanvasRenderingContext2D, x: number, y: number, [light, dark]: string[]) {
  // Fita em V, do pescoço até a medalha.
  g.lineCap = "round";
  for (const [color, width] of [["#7d1c0c", 3.4], ["#d13a1f", 2.2]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x - 8, y - 9);
    g.lineTo(x + 0.5, y + 1);
    g.lineTo(x + 9, y - 9);
    g.stroke();
  }
  const disc = (radius: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x + 0.5, y + 5.5, radius, 0, Math.PI * 2);
    g.fill();
  };
  disc(6.4, "#1b1512");
  disc(5.6, dark);
  disc(4.4, light);
  g.strokeStyle = "rgba(255,255,255,.75)";
  g.lineWidth = 1.1;
  g.beginPath();
  g.arc(x + 0.5, y + 5.5, 3, Math.PI * 1.05, Math.PI * 1.5);
  g.stroke();
}

/**
 * Pódio com os personagens de frente. Durante o mês é a parcial; com `closed`, o mês fechou:
 * os três primeiros recebem as medalhas e os outros comemoram embaixo.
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
    profileOf,
  );
  const bits = useRef<Bit[]>([]);
  const winners = racers.slice(0, 3);
  const others = racers.slice(3);
  const height = others.length ? 328 : 216;

  const stepX = (i: number, W: number) => W / 2 + [0, -1, 1][i] * Math.min(86, W * 0.31);
  const rowX = (i: number, W: number) => W / 2 + (i - (others.length - 1) / 2) * Math.min(96, (W - 16) / others.length);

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
      drawFront(g, art, x, y + 3, 124, breathing(time, i, calm));
      if (closed) drawMedal(g, x, y - (art.face ? 66 : 75), medal);
    }

    others.forEach((r, i) => {
      const art = sprites.get(r.id);
      if (!art) return;
      const x = Math.round(rowX(i, W));
      g.fillStyle = "rgba(20,24,36,.35)";
      g.fillRect(x - 18, ROW_FOOT - 3, 36, 4);
      // Na festa do mês fechado, quem ficou fora do pódio comemora pulando.
      const hop = closed && !calm ? Math.abs(Math.sin(time / 230 + i * 1.3)) * 7 : 0;
      drawFront(g, art, x, ROW_FOOT - hop, 94, breathing(time, i * 2, calm));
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
            label(r, stepX(i, width), FLOOR + 2, Math.min(84, width * 0.3), closed ? STEPS[i].name : undefined),
          )}
          {others.map((r, i) => label(r, rowX(i, width), ROW_FOOT + 5, Math.min(92, (width - 16) / others.length)))}
        </ol>
      )}
    </div>
  );
}
