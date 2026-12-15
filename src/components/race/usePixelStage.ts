import { useEffect, useRef, useState } from "react";

/** Tamanho padrão do ponto: 2×2 pixels da tela, o que dá a cara de jogo retrô. */
export const PIXEL = 2;

export type Draw = (g: CanvasRenderingContext2D, width: number, time: number, calm: boolean) => void;

/**
 * Palco que ocupa a largura disponível e redesenha a cada quadro. O cenário é desenhado em pontos
 * grandes, mas o canvas tem a resolução real da tela: os personagens saem nítidos. Fica parado
 * fora da tela. `pixel` = quantos pixels da tela cada ponto ocupa; para quem pede menos movimento
 * no sistema, `calm` vem ligado e a cena fica estática.
 */
export function usePixelStage(heightFor: (width: number) => number, draw: Draw, pixel = PIXEL) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const [width, setWidth] = useState(0);
  const height = heightFor(width);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(Math.ceil(box.clientWidth / pixel)));
    observer.observe(box);
    return () => observer.disconnect();
  }, [pixel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || !width) return;
    // Inteiro, para os blocos do cenário não borrarem em telas com zoom de 125% ou 150%.
    const scale = Math.max(2, Math.ceil(pixel * (window.devicePixelRatio || 1)));
    canvas.width = width * scale;
    canvas.height = height * scale;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let visible = true;
    const loop = (time: number) => {
      drawRef.current(g, width, time, motion.matches);
      frame = visible ? requestAnimationFrame(loop) : 0;
    };
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(loop);
    });
    watcher.observe(canvas);
    frame = requestAnimationFrame(loop);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [width, height, pixel]);

  const canvasStyle = { width: width * pixel, height: height * pixel };
  return { boxRef, canvasRef, canvasStyle, width, height };
}
