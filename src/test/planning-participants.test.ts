import { describe, expect, it } from "vitest";
import {
  OUTSIDE_PLANNING,
  draftIssues,
  participantsMinutes,
  participantsOf,
  planningPeople,
  suggestedParticipants,
  supportsParticipants,
  type Planning,
} from "@/lib/planning";
import { groupDrafts } from "@/lib/review-desk";
import { sprintHours, type ManagerSprint } from "@/lib/manager";
import { planningPeople as aiPeople } from "../../supabase/functions/planning-ai/logic";

const planning = (p: Partial<Planning>) =>
  ({ id: "p", week_start: "2026-12-11", week_end: "2026-12-24", days_off_dates: [], status: "active", ...p }) as Planning;
const people = [
  { id: "jean", is_active: true },
  { id: "lima", is_active: true },
  { id: "raphael", is_active: true },
  { id: "saiu", is_active: false },
];
const H = 60;
const cap = (h: number) => ({ work_minutes_per_day: h * H, work_days: [1, 2, 3, 4, 5] });

describe("participantes do planning", () => {
  it("sem escolha (ou sem a migration), vale o time todo ativo", () => {
    expect(participantsOf(planning({}))).toBeNull();
    expect(participantsOf(planning({ participants: null }))).toBeNull();
    expect(supportsParticipants(planning({}))).toBe(false);
    expect(supportsParticipants(planning({ participants: null }))).toBe(true);
    expect(planningPeople(people, null).map((p) => p.id)).toEqual(["jean", "lima", "raphael"]);
  });

  it("com escolha, só os participantes ativos recebem atividade, na tela e na IA", () => {
    const list = ["jean", "saiu"];
    expect(planningPeople(people, participantsOf(planning({ participants: list }))).map((p) => p.id)).toEqual(["jean"]);
    expect(aiPeople(people, list).map((p) => p.id)).toEqual(["jean"]);
    expect(aiPeople(people, null)).toHaveLength(3);
    expect(aiPeople(people, undefined)).toHaveLength(3);
  });

  it("sugere os do planning anterior mais recente; sem nenhum, todo mundo ativo", () => {
    const old = planning({ week_start: "2026-12-01", participants: ["raphael"] });
    const last = planning({ participants: ["lima", "jean", "saiu"] });
    expect(suggestedParticipants([old, last], people)).toEqual(["jean", "lima"]);
    expect(suggestedParticipants([old, last], people, "2026-12-11")).toEqual(["raphael"]);
    expect(suggestedParticipants([planning({})], people)).toEqual(["jean", "lima", "raphael"]);
  });

  it("horas do planning = soma das horas dos participantes, menos folgas", () => {
    const caps = new Map([["jean", cap(8)], ["lucas", cap(8)], ["jorge", cap(8)], ["caua", cap(8)], ["lima", cap(6)], ["calazans", cap(6)]]);
    const p = planning({});
    expect(participantsMinutes(caps.keys(), caps, p, new Map())).toBe(440 * H);
    // Um feriado tira um dia de cada um; a folga ajustada vale no lugar da jornada.
    expect(participantsMinutes(caps.keys(), caps, planning({ days_off_dates: ["2026-12-24"] }), new Map())).toBe(396 * H);
    expect(participantsMinutes(caps.keys(), caps, p, new Map([["jean", 40 * H]]))).toBe(400 * H);
  });

  it("responsável fora do planning vira pendência, e só quando há participantes", () => {
    const d = { id: "1", title: "Ajustar tela", project_id: "A", assignee_id: "raphael", decision: "include", source: "manual", review_status: null, estimated_minutes: 60, priority: "medium", kind: "new" };
    expect(draftIssues(d, undefined, new Set(["jean"]))).toEqual([OUTSIDE_PLANNING]);
    expect(draftIssues(d, undefined, new Set(["raphael"]))).toEqual([]);
    expect(draftIssues(d, undefined, null)).toEqual([]);
    expect(groupDrafts([d], [], new Map(), new Set(["jean"]))[0].pending).toBe(1);
    expect(groupDrafts([d], [], new Map())[0].pending).toBe(0);
  });

  it("Gestor: horas disponíveis só de quem veio em people", () => {
    const s = {
      week_start: "2026-12-11", week_end: "2026-12-24", days_off_dates: [], items: [], has_participants: true,
      people: [{ id: "jean", ...cap(8), available_minutes: null }, { id: "lima", ...cap(6), available_minutes: null }],
    } as unknown as ManagerSprint;
    expect(sprintHours(s)).toMatchObject({ available: 140 * H, people: 2, chosen: true });
  });
});
