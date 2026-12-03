import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/**
 * Resumo e decisões da reunião do planning, por projeto da pauta (project_id NULL = Assuntos
 * gerais). A IA escreve na mesma leitura que sugere as atividades (ai_*); o Admin pode editar
 * (summary/decisions) e a versão editada vale até ele escolher "Usar o novo".
 */
export type MeetingNote = Tables<"planning_meeting_notes">;

export type NoteView = {
  summary: string;
  decisions: string[];
  /** O Admin editou (a versão da IA ficou guardada ao lado). */
  edited: boolean;
  /** A IA escreveu de novo depois da edição e o texto dela é diferente. */
  newAi: boolean;
  empty: boolean;
};

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** O que mostrar: a versão editada, se houver; senão a da IA. */
export function noteView(n: MeetingNote | null | undefined): NoteView {
  if (!n) return { summary: "", decisions: [], edited: false, newAi: false, empty: true };
  const edited = n.summary != null || n.decisions != null;
  const summary = (edited ? n.summary ?? "" : n.ai_summary ?? "").trim();
  const decisions = edited ? n.decisions ?? [] : n.ai_decisions ?? [];
  const aiChanged = (n.ai_summary ?? "").trim() !== summary || !same(n.ai_decisions ?? [], decisions);
  const newAi =
    edited && aiChanged && !!n.ai_updated_at && (!n.edited_at || n.ai_updated_at > n.edited_at) && !!(n.ai_summary || n.ai_decisions?.length);
  return { summary, decisions, edited, newAi, empty: !summary && !decisions.length };
}

/** Decisões digitadas, uma por linha (tira marcadores e linhas vazias). */
export function parseDecisions(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

export async function fetchMeetingNotes(planningId: string) {
  const { data, error } = await supabase.from("planning_meeting_notes").select("*").eq("planning_id", planningId);
  if (error) throw error;
  return (data ?? []) as MeetingNote[];
}

/** Salva a versão editada do projeto (cria a linha se a IA ainda não escreveu). */
export async function saveMeetingNote(
  planningId: string,
  projectId: string | null,
  existing: MeetingNote | null | undefined,
  value: { summary: string; decisions: string[] }
) {
  const { data: auth } = await supabase.auth.getUser();
  const patch = { summary: value.summary.trim(), decisions: value.decisions, edited_at: new Date().toISOString(), edited_by: auth.user?.id ?? null };
  const { error } = existing
    ? await supabase.from("planning_meeting_notes").update(patch).eq("id", existing.id)
    : await supabase.from("planning_meeting_notes").insert({ planning_id: planningId, project_id: projectId, ...patch });
  if (error) throw error;
}

/** "Usar o novo": descarta a edição e volta a mostrar o que a IA escreveu. */
export async function restoreAiNote(noteId: string) {
  const { error } = await supabase
    .from("planning_meeting_notes")
    .update({ summary: null, decisions: null, edited_at: null, edited_by: null })
    .eq("id", noteId);
  if (error) throw error;
}
