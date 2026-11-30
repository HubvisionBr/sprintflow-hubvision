import { describe, expect, it } from "vitest";
import { notificationAge } from "@/lib/notifications";
import { impedimentReasonLabel, type Impediment } from "@/lib/impediments";

const now = new Date("2026-12-04T15:00:00.000Z");

describe("avisos", () => {
  it("mostra há quanto tempo o aviso chegou", () => {
    expect(notificationAge("2026-12-04T14:59:40.000Z", now)).toBe("agora");
    expect(notificationAge("2026-12-04T14:55:00.000Z", now)).toBe("há 5 min");
    expect(notificationAge("2026-12-04T12:00:00.000Z", now)).toBe("há 3 h");
    expect(notificationAge("2026-12-03T10:00:00.000Z", now)).toBe("há 1 dia");
    expect(notificationAge("2026-11-20T10:00:00.000Z", now)).toBe("20/11");
  });
});

describe("motivo no cartão", () => {
  const imp = (p: Partial<Impediment>) => ({ category: "person", blocking_user_id: null, ...p }) as Impediment;
  const names = new Map([["u1", "ana.souza@hubvision.com.br"]]);

  it("cita a pessoa de quem a tarefa depende", () => {
    expect(impedimentReasonLabel(imp({ blocking_user_id: "u1" }), names)).toBe("Dependo de outra pessoa (ana.souza)");
  });

  it("sem pessoa citada, fica só o motivo", () => {
    expect(impedimentReasonLabel(imp({ category: "study" }), names)).toBe("Preciso estudar ou pesquisar");
  });
});
