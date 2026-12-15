import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Motion, Show } from "@/lib/reactions";

const SHOW_MS = 3200;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Caminho de um emoji pela tela, conforme o jeito da reação. */
function path(motion: Motion, w: number, h: number): Keyframe[] {
  const x = rand(0, w - 48);
  const y = rand(0, h - 48);
  const at = (px: number, py: number, rest = "") => `translate(${px}px, ${py}px) ${rest}`;
  switch (motion) {
    case "rain":
      return [
        { transform: at(x, -80), opacity: 1 },
        { transform: at(x, h + 40, `rotate(${rand(-360, 360)}deg)`), opacity: 1 },
      ];
    case "walk":
      return [
        { transform: at(w + 40, y), opacity: 1 },
        { transform: at(-80, y), opacity: 1 },
      ];
    case "pop":
    case "shake":
      return [
        { transform: at(x, y, "scale(0)"), opacity: 1 },
        { transform: at(x, y, "scale(1.5)"), opacity: 1, offset: 0.3 },
        { transform: at(x, y + 24, "scale(1)"), opacity: 0 },
      ];
    default:
      return [
        { transform: at(x, h + 40), opacity: 1 },
        { transform: at(x + rand(-60, 60), -80, `rotate(${rand(-30, 30)}deg)`), opacity: 1 },
      ];
  }
}

/**
 * Reação em tela cheia: o emoji grande no meio, com o nome de quem mandou, e os outros
 * atravessando a tela. Não bloqueia cliques. Quem pede menos movimento no sistema vê só o do meio.
 */
export function ReactionBurst({ show, onDone }: { show: Show; onDone: () => void }) {
  const skyRef = useRef<HTMLDivElement>(null);
  const bigRef = useRef<HTMLDivElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const sky = skyRef.current;
    const timer = window.setTimeout(() => doneRef.current(), SHOW_MS);
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (sky && typeof sky.animate === "function") {
      bigRef.current?.animate(
        calm
          ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
          : [
              { opacity: 0, transform: "scale(0.4)" },
              { opacity: 1, transform: "scale(1.1)", offset: 0.1 },
              { opacity: 1, transform: "scale(1)", offset: 0.18 },
              { opacity: 1, transform: "scale(1)", offset: 0.85 },
              { opacity: 0, transform: "scale(0.95)" },
            ],
        { duration: SHOW_MS, fill: "both" }
      );
      if (!calm) {
        if (show.reactions.some((r) => r.motion === "shake")) {
          emojiRef.current?.animate(
            [0, -14, 14, -14, 14, -8, 8, 0].map((d) => ({ transform: `translateX(${d}px) rotate(${d}deg)` })),
            { duration: 500, iterations: 4, delay: 300 }
          );
        }
        const { innerWidth: w, innerHeight: h } = window;
        const total = Math.min(56, Math.max(26, Math.round(w / 26)));
        for (const r of show.reactions) {
          const n = Math.ceil((r.motion === "walk" ? 10 : total) / show.reactions.length);
          for (let i = 0; i < n; i++) {
            const el = document.createElement("span");
            el.textContent = r.emoji;
            el.style.cssText = `position:absolute;left:0;top:0;line-height:1;opacity:0;font-size:${rand(24, 60)}px`;
            sky.appendChild(el);
            el.animate(path(r.motion, w, h), {
              duration: r.motion === "walk" ? rand(2000, 2600) : rand(1100, 2000),
              delay: rand(0, r.motion === "walk" ? 500 : 1000),
              easing: r.motion === "rain" ? "ease-in" : r.motion === "walk" ? "linear" : "ease-out",
            });
          }
        }
      }
    }
    return () => {
      window.clearTimeout(timer);
      sky?.replaceChildren();
    };
  }, [show]);

  return createPortal(
    <div className="no-print pointer-events-none fixed inset-0 z-[100] overflow-hidden" data-testid="reaction-burst">
      <div ref={skyRef} aria-hidden className="absolute inset-0" />
      <div ref={bigRef} className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-4">
        <div ref={emojiRef} aria-hidden className="text-8xl leading-none sm:text-9xl">
          {show.reactions.map((r) => r.emoji).join("")}
        </div>
        <p className="max-w-full rounded-xl border bg-card px-4 py-2 text-center text-base font-semibold text-card-foreground shadow-lg">
          {show.caption}
        </p>
      </div>
    </div>,
    document.body
  );
}
