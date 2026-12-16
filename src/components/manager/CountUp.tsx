import { useEffect, useRef, useState } from "react";

const DURATION = 900;

/** Número que conta até o valor: do zero ao abrir e, depois, só a diferença quando ele muda. */
export function CountUp({ value, format = String }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    const from = current.current;
    const put = (n: number) => {
      current.current = n;
      setShown(n);
    };
    if (from === value) return;
    if (document.hidden || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      put(value);
      return;
    }
    let frame = 0;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / DURATION);
      put(Math.round(from + (value - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // Aba em segundo plano não anima: garante o número certo mesmo assim.
    const end = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      put(value);
    }, DURATION + 200);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(end);
    };
  }, [value]);

  return (
    <>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
