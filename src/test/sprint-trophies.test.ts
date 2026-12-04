import { describe, expect, it } from "vitest";
import { computeTrophies, seasonTrophies, type TrophyCompletion, type TrophyTask } from "@/lib/sprint-trophies";

const task = (over: Partial<TrophyTask> & { id: string }): TrophyTask => ({
  title: `Tarefa ${over.id}`,
  status: "done",
  priority: "medium",
  difficulty_level: "medium",
  task_type: null,
  assignee_id: "ana",
  user_id: "ana",
  actual_hours: null,
  depends_on_task_id: null,
  created_at: "2026-09-01T12:00:00",
  updated_at: "2026-09-02T12:00:00",
  ...over,
});

const doneAt = (id: string, when: string, user = "ana"): TrophyCompletion => ({
  roadmap_item_id: id,
  user_id: user,
  created_at: when,
});

const ids = (tasks: TrophyTask[], completions: TrophyCompletion[]) =>
  computeTrophies(tasks, completions).map((t) => `${t.id}:${t.winnerId}`);

describe("computeTrophies", () => {
  it("não premia ninguém quando nada foi concluído", () => {
    expect(computeTrophies([task({ id: "1", status: "backlog" })], [])).toEqual([]);
  });

  it("dá os troféus de volume, horas, prioridade e dificuldade a quem mais fez", () => {
    const tasks = [
      task({ id: "1", assignee_id: "ana", actual_hours: 2 }),
      task({ id: "2", assignee_id: "ana", actual_hours: 3 }),
      task({ id: "3", assignee_id: "bia", actual_hours: 9, priority: "critical", difficulty_level: "hard" }),
    ];
    const result = ids(tasks, [
      doneAt("1", "2026-09-02T14:00:00"),
      doneAt("2", "2026-09-02T15:00:00"),
      doneAt("3", "2026-09-02T16:00:00", "bia"),
    ]);
    expect(result).toContain("rolo-compressor:ana");
    expect(result).toContain("maratonista:bia");
    expect(result).toContain("caca-chefao:bia");
    expect(result).toContain("alpinista:bia");
    expect(result).toContain("fechou-a-conta:bia");
  });

  it("reconhece arqueólogo, relâmpago, coruja e madrugador pelos horários reais de conclusão", () => {
    const tasks = [
      task({ id: "velha", assignee_id: "ana", created_at: "2026-08-01T10:00:00" }),
      task({ id: "rapida", assignee_id: "bia", created_at: "2026-09-10T10:00:00" }),
      task({ id: "noite", assignee_id: "caio", created_at: "2026-09-09T10:00:00" }),
      task({ id: "cedo", assignee_id: "duda", created_at: "2026-09-09T10:00:00" }),
    ];
    const result = ids(tasks, [
      doneAt("velha", "2026-09-10T15:00:00"),
      doneAt("rapida", "2026-09-10T10:30:00"),
      doneAt("noite", "2026-09-10T23:40:00"),
      doneAt("cedo", "2026-09-11T06:10:00"),
    ]);
    expect(result).toContain("arqueologo:ana");
    expect(result).toContain("relampago:bia");
    expect(result).toContain("coruja:caio");
    expect(result).toContain("madrugador:duda");
  });

  it("ignora nos troféus de tempo as tarefas que já nasceram concluídas", () => {
    const tasks = [
      task({ id: "sync", created_at: "2026-09-10T10:00:00", updated_at: "2026-09-10T10:00:00" }),
      task({ id: "outra", created_at: "2026-09-10T09:00:00", updated_at: "2026-09-12T10:00:00" }),
    ];
    const result = ids(tasks, []);
    expect(result.some((r) => r.startsWith("relampago"))).toBe(false);
  });

  it("premia quem destravou outras tarefas e quem atuou em várias frentes", () => {
    const tasks = [
      task({ id: "base", assignee_id: "ana", task_type: "DB" }),
      task({ id: "dep", assignee_id: "bia", depends_on_task_id: "base", task_type: "BE" }),
      task({ id: "fe", assignee_id: "bia", task_type: "FE" }),
      task({ id: "n8n", assignee_id: "bia", task_type: "N8N" }),
    ];
    const result = ids(tasks, []);
    expect(result).toContain("desbloqueador:ana");
    expect(result).toContain("canivete-suico:bia");
  });

  it("informa o placar do líder e quem vem logo atrás", () => {
    const tasks = [
      task({ id: "1", assignee_id: "ana", actual_hours: 2.25 }),
      task({ id: "2", assignee_id: "ana", actual_hours: 1 }),
      task({ id: "3", assignee_id: "ana" }),
      task({ id: "4", assignee_id: "bia", actual_hours: 5 }),
      task({ id: "5", assignee_id: "bia" }),
    ];
    const trophies = computeTrophies(tasks, []);

    const most = trophies.find((t) => t.id === "rolo-compressor")!;
    expect(most).toMatchObject({ winnerId: "ana", score: 3, runnerUp: { id: "bia", score: 2 } });
    expect(most.formatScore!(3)).toBe("3 tarefas");

    const hours = trophies.find((t) => t.id === "maratonista")!;
    // Soma em minutos (actual_hours 5 = 300 min; 2,25 + 1 = 195 min), exibida em horas e minutos.
    expect(hours).toMatchObject({ winnerId: "bia", score: 300, runnerUp: { id: "ana", score: 195 } });
    expect(hours.formatScore!(195)).toBe("3h 15min");
    expect(hours.reason).toBe("5h apontados em tarefas concluídas.");
  });

  it("usa 'último suspiro' quando a sprint fecha com tarefas em aberto", () => {
    const tasks = [
      task({ id: "1" }),
      task({ id: "2" }),
      task({ id: "3", status: "backlog" }),
    ];
    const result = ids(tasks, [doneAt("1", "2026-09-02T14:00:00"), doneAt("2", "2026-09-02T15:00:00")]);
    expect(result).toContain("ultimo-suspiro:ana");
    expect(result.some((r) => r.startsWith("fechou-a-conta"))).toBe(false);
  });

  it("temporada junta as entregas do mês de todas as sprints e ignora as de fora", () => {
    const tasks = [
      // sprint solo da Ana, no fim do mês
      task({ id: "a1", assignee_id: "ana" }),
      task({ id: "a2", assignee_id: "ana" }),
      // Bia entregou mais, numa sprint do começo do mês
      task({ id: "b1", assignee_id: "bia" }),
      task({ id: "b2", assignee_id: "bia" }),
      task({ id: "b3", assignee_id: "bia" }),
      // fora da temporada: não conta
      task({ id: "c1", assignee_id: "caio" }),
      task({ id: "c2", assignee_id: "caio" }),
      task({ id: "c3", assignee_id: "caio" }),
      task({ id: "c4", assignee_id: "caio" }),
    ];
    const completions = [
      doneAt("a1", "2026-10-28T10:00:00"),
      doneAt("a2", "2026-10-29T10:00:00"),
      doneAt("b1", "2026-10-02T10:00:00", "bia"),
      doneAt("b2", "2026-10-03T10:00:00", "bia"),
      doneAt("b3", "2026-10-04T10:00:00", "bia"),
      ...["c1", "c2", "c3", "c4"].map((id) => doneAt(id, "2026-09-20T10:00:00", "caio")),
    ];
    const { trophies, deliveries } = seasonTrophies(
      tasks,
      completions,
      new Date("2026-10-01T00:00:00"),
      new Date("2026-11-01T00:00:00")
    );
    expect(deliveries).toBe(5);
    expect(trophies.find((t) => t.id === "rolo-compressor")?.winnerId).toBe("bia");
    // "quem fechou por último" não faz sentido numa temporada
    expect(trophies.some((t) => t.id === "fechou-a-conta" || t.id === "ultimo-suspiro")).toBe(false);
  });
});
