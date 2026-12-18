import { describe, expect, it } from "vitest";
import { navTourId, placeCard, tourSteps } from "@/lib/tour";
import { NEWS, audiencesOf, newsFor, unseenNews } from "@/lib/whats-new";
import { timeLines } from "@/lib/task-clock";

describe("tutorial guiado", () => {
  it("usuário comum vê Sprints da equipe e não vê Planning nem o Gestor", () => {
    const ids = tourSteps({ isAdmin: false, managerAccess: null }).map((s) => s.id);
    expect(ids).toContain("team-sprints");
    expect(ids).not.toContain("planning");
    expect(ids).not.toContain("manager-page");
    expect(ids[0]).toBe("welcome");
    expect(ids.at(-1)).toBe("help");
  });

  it("Admin vê o Planning no lugar das Sprints da equipe", () => {
    const ids = tourSteps({ isAdmin: true, managerAccess: null }).map((s) => s.id);
    expect(ids).toContain("planning");
    expect(ids).not.toContain("team-sprints");
  });

  it("quem dá suporte ao gestor ganha o item Gestor no menu", () => {
    const steps = tourSteps({ isAdmin: true, managerAccess: "support" });
    const gestor = steps.find((s) => s.id === "manager-page");
    expect(gestor?.target).toBe("nav-gestor");
    expect(gestor?.route).toBeUndefined();
  });

  it("o gestor só passa pela tela dele, sem o menu do time", () => {
    const steps = tourSteps({ isAdmin: false, managerAccess: "manager" });
    const ids = steps.map((s) => s.id);
    expect(ids).toEqual(["welcome", "manager-page", "manager-live", "manager-hours", "manager-request", "bell", "profile", "help"]);
    expect(steps.filter((s) => s.route).every((s) => s.route === "/gestor")).toBe(true);
  });

  it("os alvos do menu batem com os nomes dos itens", () => {
    expect(navTourId("Minhas tarefas")).toBe("nav-minhas-tarefas");
    expect(navTourId("Relatórios")).toBe("nav-relatorios");
    expect(navTourId("Configurações")).toBe("nav-configuracoes");
    expect(navTourId("Sprints da equipe")).toBe("nav-sprints-da-equipe");
  });
});

describe("posição do cartão do tutorial", () => {
  const vp = { width: 1280, height: 800 };
  const card = { width: 352, height: 220 };

  it("sem alvo, fica no centro", () => {
    expect(placeCard(null, card, vp)).toEqual({ top: 290, left: 464, side: "center" });
  });

  it("alvo no topo: cartão embaixo, sem sair da tela", () => {
    const p = placeCard({ top: 8, left: 1200, width: 40, height: 40 }, card, vp);
    expect(p.side).toBe("below");
    expect(p.left + card.width).toBeLessThanOrEqual(vp.width - 12);
  });

  it("menu alto na esquerda: cartão ao lado", () => {
    expect(placeCard({ top: 70, left: 10, width: 56, height: 400 }, card, vp).side).toBe("right");
  });

  it("alvo no pé da tela: cartão em cima", () => {
    expect(placeCard({ top: 740, left: 1000, width: 160, height: 44 }, card, vp).side).toBe("above");
  });
});

describe("novidades", () => {
  it("cada perfil tem os seus públicos", () => {
    expect(audiencesOf({ isAdmin: false, managerAccess: null })).toEqual(["member"]);
    expect(audiencesOf({ isAdmin: true, managerAccess: null })).toEqual(["member", "admin"]);
    expect(audiencesOf({ isAdmin: true, managerAccess: "support" })).toEqual(["member", "admin", "manager"]);
    expect(audiencesOf({ isAdmin: true, managerAccess: "manager" })).toEqual(["manager"]);
  });

  it("usuário comum não vê novidades do Admin nem do Gestor", () => {
    const ids = newsFor({ isAdmin: false, managerAccess: null }).map((n) => n.id);
    expect(ids).toContain("2026-12-17-relogio-ao-vivo");
    expect(ids).not.toContain("2026-12-17-participantes-do-planning");
    expect(ids).not.toContain("2026-12-16-tela-do-gestor");
    expect(ids).not.toContain("2026-12-17-resumo-diario");
  });

  it("o gestor só recebe links para a tela dele", () => {
    const items = newsFor({ isAdmin: false, managerAccess: "manager" });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((n) => n.to === "/gestor")).toBe(true);
    expect(items.map((n) => n.id)).not.toContain("2026-12-17-quadro-da-sprint");
  });

  it("Admin vê planning e resumo diário, do mais novo para o mais antigo", () => {
    const items = newsFor({ isAdmin: true, managerAccess: null });
    expect(items.map((n) => n.id)).toEqual(expect.arrayContaining(["2026-12-17-participantes-do-planning", "2026-12-17-resumo-diario"]));
    const dates = items.map((n) => n.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("só volta a abrir com novidade que a pessoa ainda não viu", () => {
    const items = newsFor({ isAdmin: true, managerAccess: "support" });
    expect(unseenNews(items, [])).toHaveLength(items.length);
    expect(unseenNews(items, items.map((n) => n.id))).toHaveLength(0);
    expect(unseenNews([...items, { ...items[0], id: "nova" }], items.map((n) => n.id)).map((n) => n.id)).toEqual(["nova"]);
  });

  it("ids únicos e as entregas pedidas estão na lista", () => {
    const ids = NEWS.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const part of ["participantes", "relogio-ao-vivo", "quadro-da-sprint", "tela-do-gestor", "pedidos-do-gestor", "resumo-diario"]) {
      expect(ids.some((id) => id.includes(part))).toBe(true);
    }
  });
});

describe("tempo informado e do relógio", () => {
  it("mostra os dois quando existem", () => {
    expect(timeLines(90, 72)).toEqual({ informed: 90, clock: 72, show: true });
  });
  it("sem relógio, só o informado; sem nada, não mostra", () => {
    expect(timeLines(30, 0)).toEqual({ informed: 30, clock: null, show: true });
    expect(timeLines(null, null).show).toBe(false);
  });
  it("só relógio: o informado fica vazio", () => {
    expect(timeLines(null, 15)).toEqual({ informed: null, clock: 15, show: true });
  });
});
