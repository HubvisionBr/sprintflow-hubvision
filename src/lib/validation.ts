import { z } from "zod";

export const TITLE_MAX = 160;
export const DESC_MAX = 2000;
export const COMMENT_MAX = 2000;
export const PROJECT_NAME_MAX = 120;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export const taskDraftSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "O título precisa ter ao menos 3 caracteres.")
    .max(TITLE_MAX, `O título deve ter no máximo ${TITLE_MAX} caracteres.`),
  description: z.string().trim().max(DESC_MAX, `A descrição deve ter no máximo ${DESC_MAX} caracteres.`),
  estimated_minutes: z
    .string()
    .refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= 0 && Number.isInteger(Number(v)) && Number(v) <= 60000), {
      message: "Informe os minutos estimados (número inteiro entre 0 e 60000).",
    }),
});

export const commentSchema = z
  .string()
  .trim()
  .min(1, "Escreva algo antes de enviar.")
  .max(COMMENT_MAX, `O comentário deve ter no máximo ${COMMENT_MAX} caracteres.`);

export const projectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "O nome do projeto precisa ter ao menos 2 caracteres.")
    .max(PROJECT_NAME_MAX, `O nome deve ter no máximo ${PROJECT_NAME_MAX} caracteres.`),
  description: z.string().trim().max(DESC_MAX, `A descrição deve ter no máximo ${DESC_MAX} caracteres.`),
});

/** Valida um arquivo antes do upload. Retorna null se estiver ok. */
export function validateAttachment(file: File, imagesOnly = false): string | null {
  if (file.size === 0) return `"${file.name}" está vazio.`;
  if (file.size > MAX_FILE_BYTES) return `"${file.name}" excede o limite de 10MB.`;
  if (imagesOnly && !file.type.startsWith("image/")) return "Selecione um arquivo de imagem.";
  if (!imagesOnly && file.type && !ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
    return `Tipo de arquivo não permitido: ${file.type || "desconhecido"}.`;
  }
  return null;
}

/** Extrai a primeira mensagem de erro de um ZodError de forma segura. */
export function firstZodMessage(err: unknown, fallback = "Dados inválidos."): string {
  if (err instanceof z.ZodError) return err.issues[0]?.message ?? fallback;
  return fallback;
}

export const sprintSchema = z
  .object({
    title: z.string().trim().min(1, "Informe o título da sprint.").max(120, "Título muito longo (máx 120)."),
    goal: z.string().trim().max(1000, "Objetivo muito longo (máx 1000).").optional().default(""),
    start_date: z.string().min(1, "Informe a data de início."),
    end_date: z.string().min(1, "Informe a data de término."),
  })
  .refine((v) => v.end_date >= v.start_date, {
    message: "A data de término deve ser igual ou posterior à de início.",
    path: ["end_date"],
  });
