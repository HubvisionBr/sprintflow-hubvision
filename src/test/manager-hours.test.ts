import { expect, it, vi } from "vitest";
import { hoursByPerson, type ManagerHour } from "@/lib/manager";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const row = (p: Partial<ManagerHour>): ManagerHour => ({ user_id: "ana", name: "Ana", avatar_url: null, date: "2026-12-14", measured: 0, informed: 0, done: 0, ...p });
const sprint = {
  week_start: "2026-12-11",
  week_end: "2026-12-24",
  days_off_dates: ["2026-12-15"],
  people: [{ id: "bia", work_minutes_per_day: 360, work_days: null, available_minutes: null }],
};

it("horas por pessoa e dia, sem misturar medido e informado", () => {
  const t = hoursByPerson(
    [
      row({ measured: 60, done: 3 }),
      row({ date: "2026-12-16", measured: 30, informed: 20, done: 1 }),
      row({ user_id: "bia", name: "Bia", informed: 400, done: 2 }),
      row({ user_id: "bia", name: "Bia", date: "2026-12-12", informed: 100 }),
    ],
    sprint,
    "2026-12-16"
  );
  // Sábado entra porque houve tempo; o feriado e os dias que ainda vêm, não.
  expect(t.days).toEqual(["2026-12-11", "2026-12-12", "2026-12-14", "2026-12-16"]);
  expect(t.people.map((p) => p.name)).toEqual(["Ana", "Bia"]);
  expect(t.people[0].total).toEqual({ measured: 90, informed: 20, done: 4, over: false });
  // 400 min passa da jornada de 6h da Bia.
  expect(t.people[1].days["2026-12-14"].over).toBe(true);
  expect(t.people[1].days["2026-12-12"].over).toBe(false);
  expect(t.team.total).toMatchObject({ measured: 90, informed: 520, done: 6 });
  expect(t.team.days["2026-12-14"]).toMatchObject({ measured: 60, informed: 400, done: 5 });
});
