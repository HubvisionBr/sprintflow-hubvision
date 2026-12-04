import { describe, expect, it } from "vitest";
import { formatCapacity, formatMinutesShort, formatWorkDays, parseDailyInput, weeklyCapacityMinutes } from "@/lib/work-capacity";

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
