import { describe, expect, it } from "vitest";
import {
  datesBetween,
  formatCapacity,
  formatMinutesShort,
  formatWorkDays,
  isoWeekdayOf,
  parseDailyInput,
  rangeCapacityMinutes,
  weeklyCapacityMinutes,
} from "@/lib/work-capacity";

describe("jornada por pessoa", () => {
  it("semana = jornada × dias de trabalho", () => {
    expect(weeklyCapacityMinutes({ work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] })).toBe(2400);
    expect(weeklyCapacityMinutes({ work_minutes_per_day: 360, work_days: [1, 2, 3, 4, 5] })).toBe(1800);
  });

  it("feriado ou folga tira o dia da conta", () => {
    expect(weeklyCapacityMinutes({ work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] }, [3])).toBe(1920);
    // Folga num dia em que a pessoa já não trabalha não muda nada.
    expect(weeklyCapacityMinutes({ work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] }, [6])).toBe(2400);
  });

  it("intervalo de datas: dias de trabalho da pessoa no período, menos feriados", () => {
    const c = { work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] };
    // Duas semanas (seg 07/12 a sex 18/12) = 10 dias.
    expect(rangeCapacityMinutes(c, "2026-12-07", "2026-12-18")).toBe(4800);
    // Feriado no meio de semana tira um dia; feriado no sábado não muda nada.
    expect(rangeCapacityMinutes(c, "2026-12-07", "2026-12-18", ["2026-12-09", "2026-12-12"])).toBe(4320);
    // Quem trabalha no sábado ganha os sábados do intervalo.
    expect(rangeCapacityMinutes({ work_minutes_per_day: 240, work_days: [6] }, "2026-12-07", "2026-12-20")).toBe(480);
    // Planning encurtado (qua a sex).
    expect(rangeCapacityMinutes(c, "2026-12-09", "2026-12-11")).toBe(1440);
    expect(rangeCapacityMinutes(c, "2026-12-11", "2026-12-09")).toBe(0);
  });

  it("datas e dia da semana sem fuso", () => {
    expect(datesBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(isoWeekdayOf("2026-12-07")).toBe(1);
    expect(isoWeekdayOf("2026-12-13")).toBe(7);
  });

  it("descreve os dias", () => {
    expect(formatWorkDays([1, 2, 3, 4, 5])).toBe("seg a sex");
    expect(formatWorkDays([1, 3, 5])).toBe("seg, qua e sex");
    expect(formatWorkDays([1, 2, 3, 6])).toBe("seg a qua e sáb");
    expect(formatWorkDays([1, 2])).toBe("seg e ter");
    expect(formatWorkDays([])).toBe("nenhum dia");
    expect(formatWorkDays([1, 2, 3, 4, 5, 6, 7])).toBe("todos os dias");
  });

  it("texto da jornada", () => {
    expect(formatCapacity({ work_minutes_per_day: 480, work_days: [1, 2, 3, 4, 5] })).toBe("8h/dia · seg a sex · 40h/semana");
    expect(formatMinutesShort({ work_minutes_per_day: 450, work_days: [1, 2, 3, 4, 5] })).toEqual({
      weekly: "37h 30min",
      detail: "7h 30min/dia · seg a sex",
    });
  });

  it("número sozinho na jornada é hora", () => {
    expect(parseDailyInput("8")).toBe(480);
    expect(parseDailyInput("7,5")).toBe(450);
    expect(parseDailyInput("7h30")).toBe(450);
    expect(parseDailyInput("6:00")).toBe(360);
    expect(parseDailyInput("")).toBeNull();
    expect(parseDailyInput("abc")).toBeNull();
  });
});
