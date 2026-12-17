import { describe, expect, it } from "vitest";
import {
  DAILY_LIMITS,
  INACTIVE_PERSON,
  activeProfileLabel,
  confirmReason,
  creditUserId,
  dailyPeriod,
  dailyWindow,
  fetchAllPages,
  fmtRange,
  formatDailyText,
  isActiveProject,
  isOverdueForReport,
  normalizeWhatsapp,
  type DailyTask,
} from "../../supabase/functions/team-reports/format";
import { formatWhatsapp, parseWhatsappNumbers } from "@/lib/team-reports";

// Quarta, 04/11/2026, 08:02 em Brasília.
const now = new Date("2026-11-04T11:02:00.000Z");

const task = (t: Partial<DailyTask>): DailyTask => ({
  title: "Tarefa",
  project: "Hora Point",
  person: "Dev Um",
  ...t,
});

describe("normalizeWhatsapp", () => {
  it("põe o 55 quando vem só DDD + número", () => {
    expect(normalizeWhatsapp("(11) 99999-0000")).toBe("5511999990000");
    expect(normalizeWhatsapp("11 3333-4444")).toBe("551133334444");
  });

  it("mantém DDI informado e JIDs", () => {
    expect(normalizeWhatsapp("+55 11 99999-0000")).toBe("5511999990000");
    expect(normalizeWhatsapp("120363000000000000@g.us")).toBe("120363000000000000@g.us");
  });

  it("recusa o que não parece número", () => {
    expect(normalizeWhatsapp("99999-0000")).toBeNull();
    expect(normalizeWhatsapp("lucas@")).toBeNull();
    expect(normalizeWhatsapp("   ")).toBeNull();
  });
});

describe("parseWhatsappNumbers", () => {
  it("separa por linha, vírgula ou ponto e vírgula, sem duplicar", () => {
    const r = parseWhatsappNumbers("(11) 99999-0000\n+55 11 99999-0000; 21 98888-7777, abc");
    expect(r.valid).toEqual(["5511999990000", "5521988887777"]);
    expect(r.invalid).toEqual(["abc"]);
  });

  it("formata de volta para a tela", () => {
    expect(formatWhatsapp("5511999990000")).toBe("+55 (11) 99999-0000");
    expect(formatWhatsapp("120363000000000000@g.us")).toBe("120363000000000000@g.us");
  });
});

describe("dailyPeriod (resumo do dono)", () => {
  it("na segunda, com envio de seg a sex, cobre desde sexta", () => {
    const monday = new Date("2026-11-02T11:00:00.000Z");
    const { start, end, key } = dailyPeriod(monday, [1, 2, 3, 4, 5]);
    // Sexta 00:00 até domingo 24:00 (Brasília), sem pegar nada de segunda.
    expect(start.toISOString()).toBe("2026-10-30T03:00:00.000Z");
    expect(end.toISOString()).toBe("2026-11-02T03:00:00.000Z");
    expect(key).toBe("daily:2026-11-02");
  });
});

describe("dailyWindow", () => {
  const weekdays = [1, 2, 3, 4, 5];

  it("conta das 06h às 18h do próprio dia", () => {
    const p = dailyWindow(new Date("2026-11-04T21:02:00.000Z"), weekdays); // 18:02
    expect(p.start.toISOString()).toBe("2026-11-04T09:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-11-04T21:00:00.000Z");
    expect(p.closed).toBe(true);
    expect(p.key).toBe("daily:2026-11-04");
    // Fora do expediente: de ontem às 18h até hoje às 06h.
    expect(p.outsideStart.toISOString()).toBe("2026-11-03T21:00:00.000Z");
  });

  it("antes das 18h é parcial; de madrugada ainda vale o dia anterior", () => {
    const p = dailyWindow(new Date("2026-11-04T18:20:00.000Z"), weekdays);
    expect(p).toMatchObject({ closed: false, key: "daily:2026-11-04" });
    expect(p.end.toISOString()).toBe("2026-11-04T18:20:00.000Z");
    expect(dailyWindow(new Date("2026-11-05T07:00:00.000Z"), weekdays)).toMatchObject({ closed: true, key: "daily:2026-11-04" });
  });

  it("na segunda, o fim de semana entra como fora do horário", () => {
    const p = dailyWindow(new Date("2026-11-09T21:02:00.000Z"), weekdays);
    expect(p.outsideStart.toISOString()).toBe("2026-11-06T21:00:00.000Z");
  });
});

describe("formatDailyText", () => {
  const now = new Date("2026-11-04T21:02:00.000Z"); // 18:02
  const period = dailyWindow(now, [1, 2, 3, 4, 5]);
  const base = { now, periodStart: period.start, periodEnd: period.end };

  it("visão geral no topo e, por pessoa, todos os títulos por projeto", () => {
    const { text, totalHours, people } = formatDailyText({
      ...base,
      done: [
        task({ title: "Tela de falta", hours: 2.5 }),
        task({ title: "Filtro por setor", project: "Portal", person: "Dev Dois", hours: 3 }),
        task({ title: "Refatoração", hours: 1.5 }),
      ],
      open: [
        task({ title: "Horas extras", status: "testing" }),
        task({ title: "Listas do Protheus", project: "Protheus", person: "Dev Três" }),
      ],
      overdue: [task({ title: "SSO", person: "Dev Dois", due_date: "2026-11-01T12:00:00.000Z" })],
    });

    expect(totalHours).toBe(7);
    expect(text.split("\n").slice(0, 6)).toEqual([
      "*RESUMO DIÁRIO · 04/11 (quarta-feira)*",
      "Concluídas das 06h às 18h",
      "",
      "*Visão geral*",
      "3 concluídas · 2 em andamento · 1 atrasada",
      "Horas das tarefas concluídas: 7h",
    ]);
    expect(text).toContain("*Dev Um* · 2 concluídas · 4h\nConcluídas:\n_Hora Point_\n• Tela de falta (2h 30min)\n• Refatoração (1h 30min)\nEm andamento:\n_Hora Point_\n• Horas extras");
    expect(text).toContain("*Dev Dois* · 1 concluída · 3h\nConcluída:\n_Portal_\n• Filtro por setor (3h)\nAtrasada:\n• Hora Point — SSO (venceu 01/11)");
    expect(text).toContain("*Dev Três* · 0 concluídas\nEm andamento:\n_Protheus_\n• Listas do Protheus");
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    // Quem concluiu mais vem primeiro.
    expect(people.map((p) => p.name)).toEqual(["Dev Um", "Dev Dois", "Dev Três"]);
  });

  it("avisa quando é parcial e cita à parte o que foi feito fora do horário", () => {
    const { text } = formatDailyText({
      ...base,
      periodEnd: new Date("2026-11-04T18:20:00.000Z"),
      closed: false,
      outside: { tasks: Array.from({ length: 7 }, (_, i) => task({ title: `Noite ${i}`, hours: 0.5 })), since: period.outsideStart },
      done: [task({})],
      open: [],
      overdue: [],
    });
    expect(text).toContain("Concluídas das 06h às 15h20 (parcial)");
    expect(text).toContain("1 concluída ·");
    expect(text).toContain("Fora do horário, desde 03/11 às 18h: 7 concluídas (à parte, não somadas)");
    expect(text).toContain("*Concluídas fora do horário* · 7\n_Hora Point_\n• Noite 0 (Dev Um, 30 min)");
    expect(text).toContain("Noite 6");
  });

  it("mostra todas as concluídas e em andamento, sem cortar", () => {
    const many = (k: string) => Array.from({ length: 40 }, (_, i) => task({ title: `${k}${i}\n fim` }));
    const { text } = formatDailyText({ ...base, done: many("C"), open: many("A"), overdue: [] });
    expect(text.match(/• C\d+ fim$/gm)).toHaveLength(40);
    expect(text.match(/• A\d+ fim$/gm)).toHaveLength(40);
    expect(text).not.toContain("e mais");
  });

  it("corta as atrasadas com +N tarefas", () => {
    const open = Array.from({ length: DAILY_LIMITS.overdue + 1 }, (_, i) => task({ title: `T${i}` }));
    const { text } = formatDailyText({ ...base, done: [], open: [], overdue: open });
    expect(text).toContain("• e mais 1 tarefa");
    expect(text).not.toContain(`T${DAILY_LIMITS.overdue}`);
    const more = Array.from({ length: DAILY_LIMITS.overdue + 3 }, (_, i) => task({ title: `T${i}` }));
    expect(formatDailyText({ ...base, done: [], open: [], overdue: more }).text).toContain("• e mais 3 tarefas");
  });

  it("avisa quando não houve movimentação", () => {
    const { text } = formatDailyText({ ...base, done: [], open: [], overdue: [] });
    expect(text).toContain("Nenhuma movimentação no período.");
  });
});

describe("janela do resumo do dono", () => {
  const weekdays = [1, 2, 3, 4, 5];

  it("terça cobre a segunda inteira (00:00–24:00 de Brasília)", () => {
    const tuesday = new Date("2026-11-03T11:02:00.000Z"); // 08:02
    const p = dailyPeriod(tuesday, weekdays);
    expect(p.start.toISOString()).toBe("2026-11-02T03:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-11-03T03:00:00.000Z");
    expect(fmtRange(p.start, p.end)).toBe("02/11");
  });

  it("relatórios seguidos não se sobrepõem nem deixam buraco", () => {
    const days = ["2026-10-30", "2026-11-02", "2026-11-03", "2026-11-04"].map((d) => new Date(`${d}T11:02:00.000Z`));
    const periods = days.map((d) => dailyPeriod(d, weekdays));
    for (let i = 1; i < periods.length; i++) {
      expect(periods[i].start.toISOString()).toBe(periods[i - 1].end.toISOString());
    }
    expect(fmtRange(periods[1].start, periods[1].end)).toBe("30/10 a 01/11");
  });

  it("às 23h de Brasília ainda é o mesmo dia (sem horário de verão)", () => {
    const late = new Date("2026-11-04T02:30:00.000Z"); // terça 23:30
    expect(dailyPeriod(late, weekdays).end.toISOString()).toBe("2026-11-03T03:00:00.000Z");
  });
});

describe("crédito das concluídas", () => {
  it("aprovação do QA conta para o responsável, ou para quem criou; nunca para o QA", () => {
    const base = { user_id: "criador", done_by: "qa", done_from: "testing", qa_approved_by: "qa" };
    expect(creditUserId({ ...base, assignee_id: "dev" })).toBe("dev");
    expect(creditUserId({ ...base, assignee_id: null })).toBe("criador");
  });

  it("sem QA: responsável, senão quem concluiu, senão quem criou", () => {
    expect(creditUserId({ assignee_id: null, user_id: "criador", done_by: "ana", done_from: "in_progress" })).toBe("ana");
    expect(creditUserId({ assignee_id: null, user_id: "criador", done_by: null })).toBe("criador");
  });
});

describe("atrasadas do diário", () => {
  const now = new Date("2026-11-04T11:02:00.000Z"); // quarta 08:02
  const t = (status: string, due: string | null, sprint_id: string | null = "s1") => ({ status, due_date: due, sprint_id });

  it("compara pelo dia de Brasília, não pelo horário do envio", () => {
    expect(isOverdueForReport(t("in_progress", "2026-11-04T10:00:00.000Z"), now)).toBe(false); // hoje cedo
    expect(isOverdueForReport(t("in_progress", "2026-11-04T02:59:00.000Z"), now)).toBe(true); // ontem 23:59
    expect(isOverdueForReport(t("in_progress", "2026-11-04T03:00:00.000Z"), now)).toBe(false); // hoje 00:00
  });

  it("fora: concluídas, impedidas e backlog sem sprint", () => {
    const old = "2026-10-01T12:00:00.000Z";
    expect(isOverdueForReport(t("done", old), now)).toBe(false);
    expect(isOverdueForReport(t("blocked", old), now)).toBe(false);
    expect(isOverdueForReport(t("backlog", old, null), now)).toBe(false);
    expect(isOverdueForReport(t("backlog", old, "s1"), now)).toBe(true);
    expect(isOverdueForReport(t("testing", old), now)).toBe(true);
    expect(isOverdueForReport(t("in_progress", null), now)).toBe(false);
  });
});

describe("pessoas ativas", () => {
  it("conta desativada ou aposentada (old_) não tem nome no relatório", () => {
    expect(activeProfileLabel({ id: "1", email: "ana@x.com", display_name: "Ana", is_active: true })).toBe("Ana");
    expect(activeProfileLabel({ id: "1", email: "ana@x.com", display_name: null })).toBe("ana@x.com");
    expect(activeProfileLabel({ id: "1", email: "ana@x.com", is_active: false })).toBeNull();
    expect(activeProfileLabel({ id: "1", email: "old_ana@x.com", display_name: "Ana" })).toBeNull();
    expect(activeProfileLabel(undefined)).toBeNull();
  });
});

describe("resumo diário: QA e responsável inativo", () => {
  const p = dailyPeriod(now, [1, 2, 3, 4, 5]);
  const base = { now, periodStart: p.start, periodEnd: p.end };

  it("em teste vai para 'Em teste (QA)', com todas e o tempo de cada uma, não como parada de quem fez", () => {
    const { text, people } = formatDailyText({
      ...base,
      done: [],
      open: [task({ title: "Fazendo" })],
      overdue: [],
      awaitingQa: [
        task({ title: "Nova no QA", status: "testing", qa_since: new Date(now.getTime() - 3 * 3600_000).toISOString() }),
        ...Array.from({ length: 8 }, (_, i) => task({ title: `Fila ${i}`, project: "Portal", status: "testing", qa_since: now.toISOString() })),
        task({ title: "Antiga no QA", person: "Dev Dois", status: "testing", qa_since: new Date(now.getTime() - 5 * 86400_000).toISOString() }),
      ],
    });
    expect(text).toContain("1 em andamento");
    expect(text).toContain("10 em teste (QA)");
    expect(text).toContain(
      "*Em teste (QA)* · 10\n_Hora Point_\n• Antiga no QA (Dev Dois, em teste há 5 dias)\n• Nova no QA (Dev Um, em teste há 3 h)\n_Portal_\n• Fila 0 (Dev Um, entrou agora)"
    );
    expect(text).toContain("Fila 7");
    expect(text).not.toContain("parada");
    // Quem só tem tarefa no QA não ganha seção própria.
    expect(people.map((x) => x.name)).toEqual(["Dev Um"]);
  });

  it("'Sem responsável ativo' entra nos totais e fica por último", () => {
    const { text, people } = formatDailyText({
      ...base,
      done: [task({ person: INACTIVE_PERSON, hours: 1 }), task({ person: INACTIVE_PERSON, hours: 1 })],
      open: [task({ title: "Ativa" })],
      overdue: [],
    });
    expect(text).toContain("2 concluídas · 1 em andamento");
    expect(text).toContain("Horas das tarefas concluídas: 2h");
    expect(people.map((x) => x.name)).toEqual(["Dev Um", INACTIVE_PERSON]);
  });
});

describe("resumo diário: só o que é correto", () => {
  const p = dailyPeriod(now, [1, 2, 3, 4, 5]);
  const base = { now, periodStart: p.start, periodEnd: p.end, done: [], overdue: [] };
  const doing = { status: "in_progress", status_changed_at: "2026-11-03T12:00:00.000Z" };

  it("projeto concluído ou suspenso não é ativo; sem status, é", () => {
    expect(["active", null, "completed", "suspended"].map((status) => isActiveProject({ status }))).toEqual([true, true, false, false]);
  });

  it("a confirmar: sprint vencida ou 3 dias sem mudar; o último dia da sprint ainda vale", () => {
    expect(confirmReason(doing, "2026-11-03", now)).toBe("expired");
    expect(confirmReason(doing, "2026-11-04", now)).toBeNull();
    expect(confirmReason(doing, null, now)).toBeNull();
    expect(confirmReason({ ...doing, status_changed_at: "2026-11-01T11:00:00.000Z" }, "2026-11-30", now)).toBe("stale");
    expect(confirmReason({ ...doing, status: "testing" }, "2026-11-03", now)).toBeNull();
  });

  it("a confirmar sai como contagem, mesmo para quem não tem mais nada", () => {
    const { text, people } = formatDailyText({
      ...base,
      open: [task({ title: "De hoje" })],
      toConfirm: [
        task({ title: "Velha 1", person: "Dev Dois", confirm: "expired" }),
        task({ title: "Velha 2", person: "Dev Dois", confirm: "expired" }),
        task({ title: "Velha 3", person: "Dev Dois", confirm: "stale" }),
      ],
    });
    expect(text).toContain("0 concluídas · 1 em andamento · 0 atrasadas");
    expect(text).toContain("3 a confirmar (sprint vencida ou 3+ dias sem mudar de situação)");
    expect(text).toContain("*Dev Dois* · 0 concluídas\nA confirmar: 3 atividades (2 de sprint vencida, 1 parada há 3+ dias)");
    expect(text).not.toContain("Velha");
    expect(people.map((x) => [x.name, x.open])).toEqual([["Dev Um", 1], ["Dev Dois", 0]]);
  });

  it("andamento do planning no topo; sem planning, nada muda", () => {
    const planning = { label: "Sprint 1 (02/11 a 13/11)", total: 63, done: 29, inProgress: 3, testing: 0, blocked: 1 };
    const { text } = formatDailyText({ ...base, open: [], planning });
    expect(text).toContain("*Planning · Sprint 1 (02/11 a 13/11)*\n29 de 63 concluídas (46%)\n3 em andamento · 1 impedida · 30 a fazer\n\n*Visão geral*");
    expect(formatDailyText({ ...base, open: [], planning: null }).text).not.toContain("Planning");
  });
});

describe("fetchAllPages", () => {
  it("segue pedindo páginas até vir uma incompleta (o PostgREST corta em 1000)", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => i);
    const calls: [number, number][] = [];
    const all = await fetchAllPages<number>(async (from, to) => {
      calls.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    });
    expect(all).toHaveLength(2500);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("propaga o erro da consulta", async () => {
    await expect(fetchAllPages(async () => ({ data: null, error: new Error("falhou") }))).rejects.toThrow("falhou");
  });
});
