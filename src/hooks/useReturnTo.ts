import { useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Lê o parâmetro `?voltar=/rota` com que outra tela abriu esta (ex.: o quadro Teste abre a
 * atividade no projeto). Fechar o detalhe da atividade deve levar de volta para essa tela.
 * Só aceita caminhos internos ("/teste"), nunca endereços de fora.
 */
export function safeReturnPath(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export function useReturnTo(): string | null {
  const [searchParams] = useSearchParams();
  const [returnTo] = useState(() => safeReturnPath(searchParams.get("voltar")));
  return returnTo;
}

/** Acrescenta `voltar=<rota>` a um link interno. */
export function withReturnTo(link: string, path: string): string {
  return `${link}${link.includes("?") ? "&" : "?"}voltar=${encodeURIComponent(path)}`;
}
