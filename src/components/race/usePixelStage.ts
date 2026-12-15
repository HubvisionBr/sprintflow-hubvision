import { useEffect, useRef, useState } from "react";

/** Cada ponto do desenho ocupa 2×2 pixels da tela: é o que dá a cara de jogo retrô. */
export const PIXEL = 2;

export type Draw = (g: CanvasRenderingContext2D, width: number, time: number, calm: boolean) => void;

/**
 * Palco em pixel art que ocupa a largura disponível e redesenha a cada quadro. Fica parado fora
 * da tela; para quem pede menos movimento no sistema, `calm` vem ligado e a cena fica estática.
 */
export function usePixelStage(heightFor: (width: number) => number, draw: Draw) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const [width, setWidth] = useState(0);
  const height = heightFor(width);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(Math.ceil(box.clientWidth / PIXEL)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || !width) return;
    canvas.width = width;
    canvas.height = height;
    g.imageSmoothingEnabled = false;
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
  }, [width, height]);

  const canvasStyle = { width: width * PIXEL, height: height * PIXEL, imageRendering: "pixelated" as const };
  return { boxRef, canvasRef, canvasStyle, width, height };
}
