import { describe, expect, it } from "vitest";
import {
  buildOwnerReportEmail,
  classifyOwnerItems,
  dailyPeriod,
  type OwnerItem,
  type OwnerStatusEvent,
} from "../../supabase/functions/project-owner-reports/format";

const WEEK = [1, 2, 3, 4, 5];
// Segunda, 14/12/2026, 08:00 em Brasília.
const monday = new Date("2026-12-14T11:00:00.000Z");
// Terça, 15/12/2026.
const tuesday = new Date("2026-12-15T11:00:00.000Z");

const item = (id: string, status: string, extra: Partial<OwnerItem> = {}): OwnerItem => ({
  id,
  title: `Tarefa ${id}`,
  status,
  kind: "task",
  sprint_id: "s1",
  ...extra,
});
const ev = (item_id: string, at: string, from: string | null, to: string): OwnerStatusEvent => ({ item_id, at, from, to });

describe("período do resumo dos donos", () => {
  it("segunda cobre sexta, sábado e domingo", () => {
    const p = dailyPeriod(monday, WEEK);
    expect(p.start.toISOString()).toBe("2026-12-11T03:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-12-14T03:00:00.000Z");
    const mail = buildOwnerReportEmail({ projectName: "Apollo", period: p, sections: classifyOwnerItems({ items: [], events: [], period: p, currentSprintId: null }) });
    expect(mail.subject).toBe("Apollo · Resumo de 11/12 a 13/12");
  });

  it("terça cobre só segunda", () => {
    const p = dailyPeriod(tuesday, WEEK);
    const mail = buildOwnerReportEmail({ projectName: "Apollo", period: p, sections: classifyOwnerItems({ items: [], events: [], period: p, currentSprintId: null }) });
    expect(mail.subject).toBe("Apollo · Resumo de 14/12");
  });
});

describe("classificação", () => {
  const period = dailyPeriod(monday, WEEK);

  it("concluída no período, testando, andamento, impedida, próximas", () => {
    const items = [
      item("1", "done"),
      item("2", "done"), // concluída antes do período
      item("3", "testing"),
      item("4", "in_progress"),
      item("5", "blocked"),
      item("6", "todo"),
      item("7", "backlog"),
    ];
    const events = [
      ev("1", "2026-12-12T15:00:00Z", "testing", "done"),
      ev("2", "2026-12-01T15:00:00Z", "testing", "done"),
      ev("3", "2026-12-13T15:00:00Z", "in_progress", "testing"),
      ev("4", "2026-12-12T12:00:00Z", "todo", "in_progress"),
    ];
    const s = classifyOwnerItems({ items, events, period, currentSprintId: "s1", impediments: new Map([["5", "external"]]) });
    expect(s.hasMovement).toBe(true);
    expect(s.done.map((l) => l.title)).toEqual(["Tarefa 1"]);
    expect(s.testing.map((l) => l.title)).toEqual(["Tarefa 3"]);
    expect(s.inProgress).toEqual([{ title: "Tarefa 4", note: "começou no período" }]);
    expect(s.blocked[0].note).toBe("aguardando cliente ou terceiro");
    // "A fazer" é gravado como "backlog"
    expect(s.next.map((l) => l.title)).toEqual(["Tarefa 6", "Tarefa 7"]);
    // 2 concluídas + 1 testando (0,5) de 7 na sprint = 36%
    expect(s.progress).toEqual({ done: 2, total: 7, pct: 36 });
  });

  it("tarefa que voltou do teste não é marcada como começou nem reprovada", () => {
    const items = [item("1", "in_progress")];
    const events = [ev("1", "2026-12-12T15:00:00Z", "testing", "in_progress")];
    const s = classifyOwnerItems({ items, events, period, currentSprintId: "s1" });
    expect(s.inProgress).toEqual([{ title: "Tarefa 1", note: undefined }]);
    const mail = buildOwnerReportEmail({ projectName: "P", period, sections: s });
    expect(mail.text).not.toMatch(/começou|reprovad/i);
  });

  it("em validação antigo vira contagem total", () => {
    const items = [item("1", "testing"), item("2", "testing")];
    const events = [ev("1", "2026-12-12T15:00:00Z", "in_progress", "testing"), ev("2", "2026-11-01T15:00:00Z", "in_progress", "testing")];
    const s = classifyOwnerItems({ items, events, period, currentSprintId: "s1" });
    expect(s.testing).toHaveLength(1);
    expect(s.testingOlder).toBe(1);
    expect(buildOwnerReportEmail({ projectName: "P", period, sections: s }).text).toContain("1 em validação no total");
  });

  it("sem movimento: empty, e eventos fora do período não contam", () => {
    const items = [item("1", "in_progress")];
    const events = [ev("1", "2026-12-14T12:00:00Z", "todo", "in_progress")]; // hoje, depois do fim
    const s = classifyOwnerItems({ items, events, period, currentSprintId: "s1" });
    expect(s.hasMovement).toBe(false);
    const mail = buildOwnerReportEmail({ projectName: "P", period, sections: s });
    expect(mail.empty).toBe(true);
    expect(mail.text).toContain("Nada se movimentou");
  });

  it("criação com status conta como movimento", () => {
    const s = classifyOwnerItems({
      items: [item("1", "todo")],
      events: [ev("1", "2026-12-12T10:00:00Z", null, "todo")],
      period,
      currentSprintId: "s1",
    });
    expect(s.hasMovement).toBe(true);
  });

  it("próximas limita a 8 e mostra +N", () => {
    const items = Array.from({ length: 10 }, (_, i) => item(String(i), "todo"));
    const s = classifyOwnerItems({ items, events: [ev("0", "2026-12-12T10:00:00Z", null, "todo")], period, currentSprintId: "s1" });
    expect(s.next).toHaveLength(8);
    expect(s.nextMore).toBe(2);
    expect(buildOwnerReportEmail({ projectName: "P", period, sections: s }).text).toContain("e mais 2 atividades");
  });
});

describe("e-mail", () => {
  const period = dailyPeriod(monday, WEEK);
  const items = [item("1", "done", { title: "<b>Login</b> & \"cadastro\"", kind: "bug" }), item("2", "in_progress", { title: "API" })];
  const events = [ev("1", "2026-12-12T15:00:00Z", "testing", "done")];
  const sections = classifyOwnerItems({ items, events, period, currentSprintId: "s1" });
  const mail = buildOwnerReportEmail({ projectName: "Projeto <X>", period, recipientName: "Maria", sections });

  it("saudação, rodapé e prefixo de bug", () => {
    expect(mail.text).toContain("Olá, Maria!");
    expect(mail.text).toContain("Você recebe este resumo porque é responsável pelo projeto Projeto <X> junto à HubVision.");
    expect(mail.text).toContain("Bug: <b>Login</b>");
  });

  it("escapa HTML e não tem links nem botões", () => {
    expect(mail.html).not.toContain("<b>Login</b>");
    expect(mail.html).toContain("&lt;b&gt;Login&lt;/b&gt;");
    expect(mail.html).toContain("Projeto &lt;X&gt;");
    expect(mail.html).not.toMatch(/<a |href=/);
  });

  it("sem horas em lugar nenhum", () => {
    expect(mail.text).not.toMatch(/\b\d+(,\d+)?\s?(h|min)\b/);
    expect(mail.html).not.toMatch(/>\s*\d+\s?h\b/);
  });

  it("seções vazias são omitidas", () => {
    expect(mail.text).toContain("Concluídas");
    expect(mail.text).toContain("Em andamento");
    expect(mail.text).not.toContain("Impedidas");
    expect(mail.text).not.toContain("Próximas");
    expect(mail.text).toContain("50% · 1 de 2 concluídas");
  });
});
