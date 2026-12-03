import type { Transcript } from "@/lib/transcript";
import type { Recording } from "@/lib/recording";
import type { AiJob } from "@/lib/planning-ai";

/**
 * Reunião do planning dividida por projeto (a pauta). Cada projeto da pauta (e os Assuntos
 * gerais) tem as suas partes de transcrição, as suas gravações e a leitura da IA.
 * Funções puras: testadas no Vitest.
 */

/** Chave dos Assuntos gerais (sem projeto). */
export const GENERAL = "geral";
export const GENERAL_LABEL = "Assuntos gerais";

export const topicKey = (projectId: string | null | undefined) => projectId ?? GENERAL;
export const topicProjectId = (key: string) => (key === GENERAL ? null : key);

export type Topic = {
  key: string;
  projectId: string | null;
  name: string;
  /** Está na pauta (os Assuntos gerais sempre estão). */
  inAgenda: boolean;
  /** Partes da transcrição, da mais antiga para a mais nova. */
  parts: Transcript[];
  /** Gravações ainda não terminadas (enviando, na fila ou com erro), da mais nova para a mais antiga. */
  openRecordings: Recording[];
  /** Último pedido da IA para este projeto. */
  job: AiJob | null;
};

/**
 * Monta a pauta: os projetos na ordem combinada, depois os que têm algo mas saíram da pauta
 * (ex.: transcrição antiga), e os Assuntos gerais no fim.
 */
export function buildTopics(args: {
  agenda: string[];
  projectName: Map<string, string>;
  parts: Transcript[];
  recordings: Recording[];
  jobs: AiJob[];
}): Topic[] {
  const { agenda, projectName, parts, recordings, jobs } = args;
  const keys: string[] = [];
  const add = (k: string) => {
    if (!keys.includes(k)) keys.push(k);
  };
  agenda.forEach(add);
  // Fora da pauta, o projeto só aparece se ainda tem conversa (parte ou gravação em andamento);
  // um pedido antigo da IA sozinho não segura o cartão.
  for (const x of [...parts, ...recordings.filter((r) => r.status !== "done")]) if (x.project_id) add(x.project_id);
  add(GENERAL);

  const byCreated = <T extends { created_at: string }>(list: T[]) => [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return keys.map((key) => {
    const projectId = topicProjectId(key);
    const mine = <T extends { project_id: string | null }>(list: T[]) => list.filter((x) => topicKey(x.project_id) === key);
    const myJobs = byCreated(mine(jobs));
    return {
      key,
      projectId,
      name: projectId ? projectName.get(projectId) ?? "Projeto" : GENERAL_LABEL,
      inAgenda: !projectId || agenda.includes(projectId),
      parts: byCreated(mine(parts)),
      openRecordings: byCreated(mine(recordings).filter((r) => r.status !== "done")).reverse(),
      job: myJobs.length ? myJobs[myJobs.length - 1] : null,
    };
  });
}

/** Texto do projeto: as partes juntas, em ordem (com o arquivo de cada uma quando há mais de uma). */
export function topicText(parts: Pick<Transcript, "content" | "file_name">[]) {
  if (parts.length === 1) return parts[0].content;
  return parts.map((p, i) => `--- Parte ${i + 1}${p.file_name ? ` (${p.file_name})` : ""} ---\n${p.content.trim()}`).join("\n\n");
}

/** A reunião inteira, projeto por projeto (para o PDF da ata). */
export function meetingText(topics: Pick<Topic, "name" | "parts">[]) {
  const withText = topics.filter((t) => t.parts.length);
  if (!withText.length) return null;
  return withText.map((t) => `== ${t.name} ==\n${topicText(t.parts)}`).join("\n\n");
}

export type TopicState = "empty" | "recording" | "transcribing" | "waiting_ai" | "reading" | "ready" | "error";

/**
 * Em que pé está o projeto: sem nada, gravação sendo enviada, transcrevendo, esperando a IA
 * começar, IA lendo, pronto ou com erro.
 */
export function topicState(t: Pick<Topic, "parts" | "openRecordings" | "job">, aiEnabled: boolean): TopicState {
  if (t.openRecordings.some((r) => r.status === "error")) return "error";
  if (t.openRecordings.some((r) => r.status === "queued")) return "transcribing";
  if (t.openRecordings.some((r) => r.status === "uploading")) return "recording";
  if (!t.parts.length) return "empty";
  if (t.job && ["queued", "merging"].includes(t.job.status)) return "reading";
  const newest = t.parts.reduce((m, p) => (p.updated_at > m ? p.updated_at : m), "");
  if (!t.job || t.job.created_at < newest) return aiEnabled ? "waiting_ai" : "ready";
  if (t.job.status === "error") return "error";
  return "ready";
}

/** Mexe na ordem da pauta: sobe (-1) ou desce (+1) um projeto. */
export function moveInAgenda(agenda: string[], projectId: string, delta: -1 | 1) {
  const i = agenda.indexOf(projectId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= agenda.length) return agenda;
  const next = [...agenda];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
