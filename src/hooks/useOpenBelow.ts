import { useCallback, useRef, type ForwardedRef } from "react";

/** Distância até o campo mais a folga até a borda da tela. */
const GAP = 16;
/** Altura que vale a pena garantir antes de abrir, rolando a tela se precisar. */
const COMFORT = 320;
const MIN_ROOM = 96;

const roomBelow = (trigger: Element) => window.innerHeight - trigger.getBoundingClientRect().bottom - GAP;

/**
 * Menus, listas e calendários abrem sempre para baixo e nunca passam da borda da tela.
 * O Radix vira o menu para cima quando a altura natural não cabe; aqui a altura é limitada
 * antes de ele medir (variável --room-below), então nunca há motivo para virar. Se o campo
 * está no fim da tela, a janela ou a página sobe o que falta e volta ao fechar.
 *
 * Use o retorno como ref do conteúdo, que precisa ter max-height com var(--room-below).
 */
export function useOpenBelow(forwarded: ForwardedRef<HTMLDivElement>, enabled = true) {
  const cleanup = useRef<(() => void) | null>(null);
  const current = useRef<HTMLDivElement | null>(null);
  const measured = useRef<HTMLDivElement | null>(null);

  return useCallback(
    (node: HTMLDivElement | null) => {
      if (typeof forwarded === "function") forwarded(node);
      else if (forwarded) forwarded.current = node;

      // O Radix troca a ref a cada desenho (null e de novo o mesmo elemento): mede só uma vez.
      current.current = node;
      if (!node) {
        queueMicrotask(() => {
          if (current.current) return;
          cleanup.current?.();
          cleanup.current = null;
          measured.current = null;
        });
        return;
      }
      if (!enabled || node === measured.current) return;
      cleanup.current?.();
      cleanup.current = null;
      measured.current = node;
      // O Radix liga o botão ao conteúdo por aria-controls.
      const trigger = node.id ? document.querySelector(`[aria-controls="${node.id}"]`) : null;
      if (!trigger) return;

      const undo = makeRoom(trigger, Math.min(node.scrollHeight, COMFORT));
      const update = () => node.style.setProperty("--room-below", `${Math.max(roomBelow(trigger), MIN_ROOM)}px`);
      update();
      window.addEventListener("resize", update);
      window.addEventListener("scroll", update, true);
      cleanup.current = () => {
        window.removeEventListener("resize", update);
        window.removeEventListener("scroll", update, true);
        undo();
      };
    },
    [forwarded, enabled]
  );
}

/** Sobe o campo até sobrar `wanted` embaixo dele. Devolve como desfazer o que não é rolagem. */
function makeRoom(trigger: Element, wanted: number): () => void {
  const missing = () => wanted - roomBelow(trigger);
  if (missing() <= 0) return () => {};

  for (let el = trigger.parentElement; el && el !== document.body && missing() > 0; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop += missing();
  }
  if (missing() <= 0) return () => {};

  // Janela que já rolou tudo (ou não rola): sobe inteira, sem sair pelo topo.
  const dialog = trigger.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  if (dialog) {
    const lift = Math.min(missing(), dialog.getBoundingClientRect().top - 8);
    if (lift <= 0) return () => {};
    const before = dialog.style.translate;
    dialog.style.translate = `0 ${-lift}px`;
    return () => {
      dialog.style.translate = before;
    };
  }

  window.scrollBy({ top: missing(), behavior: "instant" });
  if (missing() <= 0) return () => {};

  // A página já está no fim: ganha um espaço embaixo enquanto o menu estiver aberto.
  const before = document.body.style.paddingBottom;
  const base = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  document.body.style.paddingBottom = `${base + missing()}px`;
  window.scrollBy({ top: missing(), behavior: "instant" });
  return () => {
    document.body.style.paddingBottom = before;
  };
}
