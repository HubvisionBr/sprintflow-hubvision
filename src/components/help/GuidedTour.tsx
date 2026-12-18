import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { placeCard, type CardPlacement, type TourStep } from "@/lib/tour";
import { cn } from "@/lib/utils";

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 6;
const MOBILE = 640;

/** O elemento do passo, se estiver visível na tela (o que está escondido não conta). */
function findTarget(target?: string): HTMLElement | null {
  if (!target) return null;
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`));
  return nodes.find((n) => {
    const r = n.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }) ?? null;
}

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Passo a passo por cima da tela: escurece tudo, acende o que está sendo explicado e mostra um
 * cartão com Voltar, Próximo e Pular. Setas do teclado andam, Esc fecha. No celular o cartão fica
 * preso embaixo (ou em cima, quando o alvo está na metade de baixo). Sem animação para quem pediu menos movimento no aparelho.
 */
export function GuidedTour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [place, setPlace] = useState<CardPlacement | null>(null);
  const [mobile, setMobile] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const step = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  // Passo de outra tela: abre a tela primeiro.
  useEffect(() => {
    if (open && step?.route && location.pathname !== step.route) navigate(step.route);
  }, [open, step, location.pathname, navigate]);

  const measure = useCallback(() => {
    if (!step) return;
    const el = findTarget(step.target);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < MOBILE;
    setMobile(isMobile);
    const r = el?.getBoundingClientRect();
    const next = r ? { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 } : null;
    setRect((prev) =>
      prev && next && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height
        ? prev
        : next
    );
    const card = cardRef.current?.getBoundingClientRect();
    setPlace(placeCard(next, { width: card?.width ?? 352, height: card?.height ?? 220 }, { width: vw, height: vh }));
  }, [step]);

  // Ao trocar de passo: traz o alvo para a tela e mede. O alvo pode demorar a aparecer
  // (tela que acabou de abrir), então mede de novo por um tempo curto.
  useLayoutEffect(() => {
    if (!open || !step) return;
    const el = findTarget(step.target);
    const offScreen = (n: HTMLElement) => {
      const r = n.getBoundingClientRect();
      return r.top < 64 || r.bottom > window.innerHeight - 16 || r.left < 0 || r.right > window.innerWidth;
    };
    let jump: number | undefined;
    if (el && offScreen(el)) {
      el.scrollIntoView({ block: "center", inline: "center", behavior: reducedMotion() ? "auto" : "smooth" });
      // Se a rolagem suave não acontecer (aba em segundo plano, por exemplo), pula direto.
      jump = window.setTimeout(() => {
        if (offScreen(el)) el.scrollIntoView({ block: "center", inline: "center" });
      }, 700);
    }
    measure();
    const timer = window.setInterval(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(jump);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, step, measure, location.pathname]);

  const next = useCallback(() => (last ? onClose() : setIndex((i) => i + 1)), [last, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, back, onClose]);

  // O foco vai para o cartão a cada passo, para o leitor de tela anunciar o texto.
  useEffect(() => {
    if (open) cardRef.current?.focus({ preventScroll: true });
  }, [open, index]);

  if (!open || !step) return null;

  const move = "motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out";

  return createPortal(
    <div className="fixed inset-0 z-[70]" role="presentation">
      {/* Escurece tudo e deixa um buraco sobre o alvo. Clicar fora não faz nada. */}
      {rect ? (
        <div
          aria-hidden
          className={cn("pointer-events-none fixed rounded-xl ring-2 ring-primary", move)}
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-black/55 motion-safe:animate-fade-in" />
      )}

      <Card
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className={cn(
          "fixed z-[71] flex flex-col gap-3 p-5 shadow-xl outline-none",
          mobile ? (rect && rect.top + rect.height / 2 > window.innerHeight / 2 ? "inset-x-3 top-3" : "inset-x-3 bottom-3") : "w-[22rem]",
          !mobile && move
        )}
        style={mobile || !place ? undefined : { top: place.top, left: place.left }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1" aria-hidden>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className={cn(
                  "h-1.5 rounded-full motion-safe:transition-all motion-safe:duration-300",
                  i === index ? "w-5 bg-primary" : i < index ? "w-1.5 bg-primary/50" : "w-1.5 bg-muted-foreground/25"
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar o tutorial"
            className="-mr-1.5 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div key={step.id} className="space-y-1.5 motion-safe:animate-fade-up">
          <p className="text-xs font-medium text-muted-foreground">
            Passo {index + 1} de {steps.length}
          </p>
          <h2 id="tour-title" className="font-display text-lg font-semibold leading-snug">
            {step.title}
          </h2>
          <p id="tour-body" className="text-sm leading-relaxed text-muted-foreground">
            {step.body}
          </p>
        </div>

        <div className="mt-1 flex items-center justify-between gap-2">
          {last ? (
            <span />
          ) : (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClose}>
              Pular
            </Button>
          )}
          <div className="flex items-center gap-2">
            {index > 0 && (
              <Button variant="outline" size="sm" onClick={back}>
                <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden /> Voltar
              </Button>
            )}
            <Button size="sm" onClick={next}>
              {last ? (
                <>
                  <Check className="mr-1 h-3.5 w-3.5" aria-hidden /> Concluir
                </>
              ) : (
                <>
                  Próximo <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                </>
              )}
            </Button>
          </div>
        </div>
      </Card>
    </div>,
    document.body
  );
}
