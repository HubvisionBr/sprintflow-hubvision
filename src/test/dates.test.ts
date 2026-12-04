import { describe, expect, it } from "vitest";
import { isoToDisplay, maskDate, parseTypedDate, rangeLabel } from "@/lib/dates";

describe("data digitada", () => {
  it("põe as barras enquanto a pessoa digita", () => {
    expect(maskDate("0")).toBe("0");
    expect(maskDate("0712")).toBe("07/12");
    expect(maskDate("07122026")).toBe("07/12/2026");
    expect(maskDate("07/12/2026999")).toBe("07/12/2026");
  });

  it("só aceita datas completas que existem", () => {
    expect(parseTypedDate("07/12/2026")).toBe("2026-12-07");
    expect(parseTypedDate("29/02/2028")).toBe("2028-02-29");
    expect(parseTypedDate("31/02/2026")).toBeNull();
    expect(parseTypedDate("07/12/26")).toBeNull();
    expect(isoToDisplay("2026-12-07")).toBe("07/12/2026");
    expect(isoToDisplay("")).toBe("");
  });

  it("escreve o período do filtro", () => {
    expect(rangeLabel("2026-12-01", "2026-12-07")).toBe("01/12 – 07/12/2026");
    expect(rangeLabel("2025-12-20", "2026-01-05")).toBe("20/12/2025 – 05/01/2026");
    expect(rangeLabel("2026-12-01", "")).toBe("A partir de 01/12/2026");
    expect(rangeLabel("", "2026-12-07")).toBe("Até 07/12/2026");
    expect(rangeLabel("", "")).toBe("");
  });
});

import { presetFor, presetRange } from "@/lib/dates";

describe("períodos rápidos", () => {
  const today = new Date(2026, 11, 7);

  it("calcula as datas de cada atalho", () => {
    expect(presetRange("today", today)).toEqual({ from: "2026-12-07", to: "2026-12-07" });
    expect(presetRange("7d", today)).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(presetRange("30d", today)).toEqual({ from: "2026-11-08", to: "2026-12-07" });
    expect(presetRange("month", today)).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(presetRange("any", today)).toEqual({ from: "", to: "" });
  });

  it("reconhece o atalho pelas datas; o resto é personalizado", () => {
    expect(presetFor("", "", today)).toBe("any");
    expect(presetFor("2026-12-01", "2026-12-07", today)).toBe("7d");
    expect(presetFor("2026-12-08", "2026-12-18", today)).toBe("custom");
  });
});
