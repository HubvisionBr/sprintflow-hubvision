import { describe, expect, it } from "vitest";
import {
  estimatedMinutes,
  formatMinutes,
  formatWorkTime,
  formatWorkTimeValue,
  parseMinutesInput,
  workTimeValue,
  workedMinutes,
} from "@/lib/work-time";
import { shortTime } from "../../supabase/functions/team-reports/format";

describe("tempo apontado em minutos", () => {
  it("lê os minutos da linha e, nas linhas antigas, converte as horas", () => {
    expect(workedMinutes({ actual_minutes: 90, actual_hours: 1.5 })).toBe(90);
    expect(workedMinutes({ actual_minutes: null, actual_hours: 2.5 })).toBe(150);
    expect(workedMinutes({ actual_hours: 0.8333 })).toBe(50);
    expect(workedMinutes({ actual_minutes: null, actual_hours: null })).toBeNull();
    expect(estimatedMinutes({ estimated_hours: 3 })).toBe(180);
  });

  it("formata somas em minutos e horas com minutos", () => {
    expect(formatMinutes(0)).toBe("0 min");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(60)).toBe("1h");
    expect(formatMinutes(150)).toBe("2h 30min");
    expect(formatMinutes(1250)).toBe("20h 50min");
  });

  it("respeita a unidade escolhida no seletor", () => {
    expect(formatWorkTime(1250, "min")).toBe("1.250 min");
    expect(formatWorkTime(1250, "h")).toBe("20h 50min");
    expect(workTimeValue(1250, "min")).toBe(1250);
    expect(workTimeValue(1250, "h")).toBe(20.8);
    expect(formatWorkTimeValue(20.8, "h")).toBe("20,8 h");
    expect(formatWorkTimeValue(1250, "min")).toBe("1.250 min");
  });

  it("entende minutos e, por conveniência, horas com minutos", () => {
    expect(parseMinutesInput("90")).toBe(90);
    expect(parseMinutesInput(" 45 ")).toBe(45);
    expect(parseMinutesInput("45min")).toBe(45);
    expect(parseMinutesInput("1h30")).toBe(90);
    expect(parseMinutesInput("1h 30min")).toBe(90);
    expect(parseMinutesInput("2h")).toBe(120);
    expect(parseMinutesInput("1,5h")).toBe(90);
    expect(parseMinutesInput("1:30")).toBe(90);
    expect(parseMinutesInput("")).toBeNull();
    expect(parseMinutesInput("abc")).toBeNull();
    expect(parseMinutesInput("1h75")).toBeNull();
    expect(parseMinutesInput("2.5")).toBeNull();
  });

  it("texto do WhatsApp: horas do banco viram horas e minutos", () => {
    expect(shortTime(0.75)).toBe("45 min");
    expect(shortTime(4)).toBe("4h");
    expect(shortTime(7.5)).toBe("7h 30min");
    expect(shortTime(0.8333)).toBe("50 min");
  });
});
