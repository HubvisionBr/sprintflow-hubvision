import { supabase } from "@/integrations/supabase/client";
import { profileLabel, type Profile } from "@/hooks/useProfiles";
import {
  PLANNING_STATUS_LABEL,
  computeLoads,
  fetchCapacityAdjustments,
  fetchDrafts,
  isIncluded,
  weekLabel,
  workWeekDays,
  type Planning,
  type PlanningDraft,
} from "@/lib/planning";
import { fetchTranscripts } from "@/lib/transcript";
import { buildTopics, meetingText } from "@/lib/meeting";
import { DEFAULT_CAPACITY, type WorkCapacity } from "@/lib/work-capacity";
import type { PdfPerson, PdfTask, PlanningPdfInput } from "@/lib/planning-pdf";

const TAG: Record<string, string | null> = { new: null, existing: "do backlog", carryover: "semana anterior" };

/** Monta o conteúdo do PDF a partir dos dados já carregados (sem banco: testável). */
export function planningPdfInput(args: {
  planning: Planning;
  drafts: PlanningDraft[];
  profiles: (Profile & Partial<WorkCapacity>)[];
  projectName: Map<string, string>;
  adjustments: Map<string, number>;
  transcript: string | null;
  now?: Date;
}): PlanningPdfInput {
  const { planning, drafts, profiles, projectName, adjustments } = args;
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const capacities = new Map<string, WorkCapacity>(
    profiles.map((p) => [
      p.id,
      {
        work_minutes_per_day: p.work_minutes_per_day ?? DEFAULT_CAPACITY.work_minutes_per_day,
        work_days: p.work_days ?? DEFAULT_CAPACITY.work_days,
      },
    ])
  );
  const included = drafts.filter(isIncluded);
  const task = (d: PlanningDraft, tag?: string | null): PdfTask => ({
    title: d.title || "Sem título",
    project: d.project_id ? projectName.get(d.project_id) ?? "Projeto" : "Projeto a definir",
    minutes: d.estimated_minutes,
    tag: tag !== undefined ? tag : TAG[d.kind] ?? null,
  });

  const loads = computeLoads(included, capacities, planning.days_off, adjustments);
  const people: PdfPerson[] = loads
    .map((l) => ({
      name: profileLabel(byId.get(l.userId)),
      minutes: l.minutes,
      available: l.available,
      tasks: included.filter((d) => d.assignee_id === l.userId).map((d) => task(d)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const toBacklog = drafts
    .filter((d) => d.kind === "carryover" && !isIncluded(d))
    .map((d) => task(d, d.assignee_id ? profileLabel(byId.get(d.assignee_id)) : null));

  return {
    weekLabel: weekLabel(planning.week_start),
    year: Number(planning.week_end.slice(0, 4)),
    statusLabel: PLANNING_STATUS_LABEL[planning.status] ?? planning.status,
    notes: planning.notes,
    daysOff: workWeekDays(planning.week_start)
      .filter((d) => planning.days_off.includes(d.iso))
      .map((d) => `${d.name.toLowerCase()} ${d.date}`),
    people,
    unassigned: included.filter((d) => !d.assignee_id).map((d) => task(d)),
    toBacklog,
    totals: {
      tasks: included.length,
      people: people.length,
      projects: new Set(included.map((d) => d.project_id).filter(Boolean)).size,
      minutes: included.reduce((s, d) => s + (d.estimated_minutes ?? 0), 0),
    },
    transcript: args.transcript,
    generatedAt: args.now ?? new Date(),
  };
}

/** Busca o que falta no banco e gera o PDF da ata (o gerador é carregado só aqui). */
export async function downloadPlanningPdf(planning: Planning, withTranscript: boolean) {
  const [drafts, adjustments, profilesRes, projectsRes, parts] = await Promise.all([
    fetchDrafts(planning.id),
    fetchCapacityAdjustments(planning.id),
    supabase.from("profiles").select("*"),
    supabase.from("projects").select("id, name"),
    withTranscript ? fetchTranscripts(planning.id) : Promise.resolve([]),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (projectsRes.error) throw projectsRes.error;
  const projectName = new Map((projectsRes.data ?? []).map((p) => [p.id, p.name]));

  // Transcrição projeto por projeto, na ordem da pauta.
  const transcript = parts.length
    ? meetingText(buildTopics({ agenda: planning.agenda ?? [], projectName, parts, recordings: [], jobs: [] }))
    : null;

  const input = planningPdfInput({
    planning,
    drafts,
    profiles: (profilesRes.data ?? []) as (Profile & Partial<WorkCapacity>)[],
    projectName,
    adjustments: new Map(adjustments.map((a) => [a.user_id, a.available_minutes])),
    transcript,
  });

  const { renderPlanningPdf } = await import("@/lib/planning-pdf");
  const pdf = await renderPlanningPdf(input);
  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `planning-semana-${planning.week_start}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
