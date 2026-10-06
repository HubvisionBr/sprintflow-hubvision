import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Seta de voltar: retorna para a tela de onde o usuário veio.
 * Só usa o destino fixo quando não há tela anterior dentro do app
 * (link aberto direto, nova aba, página recarregada como primeira entrada).
 */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback(() => {
    // "default" é a chave da primeira entrada do histórico nesta sessão do app.
    if (location.key !== "default") navigate(-1);
    else navigate(fallback);
  }, [navigate, location.key, fallback]);
}
