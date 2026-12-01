import { toast } from "sonner";

/**
 * Traduz erros técnicos (Postgres / Supabase / rede) em mensagens amigáveis em pt-BR.
 * Nunca expõe detalhes internos do banco para o usuário final.
 */

const CODE_MESSAGES: Record<string, string> = {
  "23505": "Este registro já existe.",
  "23503": "Não foi possível concluir: existem dados relacionados a este item.",
  "23502": "Preencha todos os campos obrigatórios.",
  "23514": "Algum valor informado não é válido. Revise os campos.",
  "22P02": "Formato de dado inválido.",
  "42501": "Você não tem permissão para realizar esta ação.",
  "PGRST301": "Sua sessão expirou. Entre novamente.",
  "PGRST116": "Registro não encontrado ou sem permissão de acesso.",
};

const MESSAGE_PATTERNS: { test: RegExp; message: string }[] = [
  { test: /row-level security|violates row-level/i, message: "Você não tem permissão para realizar esta ação." },
  { test: /jwt|token .*expired|invalid claim/i, message: "Sua sessão expirou. Entre novamente." },
  { test: /failed to fetch|network ?error|load failed/i, message: "Falha de conexão. Verifique sua internet e tente novamente." },
  { test: /timeout|timed out/i, message: "A operação demorou demais. Tente novamente." },
  { test: /invalid login credentials/i, message: "E-mail ou senha incorretos." },
  { test: /email not confirmed/i, message: "Confirme seu e-mail antes de entrar." },
  { test: /user already registered/i, message: "Este e-mail já está cadastrado." },
  { test: /password should be at least/i, message: "A senha precisa ter no mínimo 6 caracteres." },
  { test: /payload too large|exceeded the maximum|file size/i, message: "Arquivo muito grande." },
  { test: /duplicate key/i, message: "Este registro já existe." },
  { test: /rate limit|too many requests/i, message: "Muitas tentativas. Aguarde alguns instantes." },
];

/** Códigos que nossas funções do banco usam com mensagem pronta para a pessoa. */
const DB_RULE_CODES = new Set(["23514", "42501", "P0001", "P0002", "22023"]);
/** Sinais de mensagem técnica do Postgres (essas nunca vão para a tela). */
const TECHNICAL_DB_TEXT =
  /[{}]|::|relation |column |function |constraint|violates|null value|syntax error|duplicate key|permission denied|row-level|pgrst/i;

export function getErrorMessage(error: unknown, fallback = "Algo deu errado. Tente novamente."): string {
  if (!error) return fallback;

  const anyErr = error as { code?: string; message?: string; error_description?: string; details?: string };
  const code = typeof anyErr?.code === "string" ? anyErr.code : undefined;
  const raw =
    (typeof error === "string" ? error : undefined) ??
    anyErr?.message ??
    anyErr?.error_description ??
    anyErr?.details ??
    "";

  // Regras do banco escritas por nós (RAISE EXCEPTION em português) já explicam o problema:
  // mostra a frase original. Mensagem técnica do Postgres continua trocada pela genérica.
  if (code && DB_RULE_CODES.has(code) && raw && raw.length <= 220 && !TECHNICAL_DB_TEXT.test(raw)) {
    return raw;
  }
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];

  for (const { test, message } of MESSAGE_PATTERNS) {
    if (test.test(raw)) return message;
  }

  // Mensagens curtas e legíveis podem ser exibidas; jargão técnico não.
  if (raw && raw.length <= 120 && !/[{}]|::|relation |column |function /i.test(raw)) {
    return raw;
  }
  return fallback;
}

/** Loga o erro real no console (para depuração) e mostra um toast amigável. */
export function notifyError(error: unknown, fallback?: string) {
  if (import.meta.env.DEV) console.error("[app-error]", error);
  toast.error(getErrorMessage(error, fallback));
}
