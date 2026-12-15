import { describe, expect, it } from "vitest";
import { buildShow, joinNames, reactionGroups, type ReceivedReaction } from "@/lib/reactions";
import migration from "../../supabase/migrations/20270101000000_reacoes.sql?raw";

const got = (sender_name: string, reaction: string): ReceivedReaction => ({
  id: `${sender_name}-${reaction}`,
  reaction,
  created_at: "2026-12-15T12:00:00Z",
  sender_id: sender_name,
  sender_name,
});

describe("reações", () => {
  it("junta os nomes de quem mandou, sem repetir", () => {
    expect(joinNames(["Pedro"])).toBe("Pedro");
    expect(joinNames(["Pedro", "Bia", "Pedro"])).toBe("Pedro e Bia");
    expect(joinNames(["Pedro", "Bia", "Ana", "Jean"])).toBe("Pedro, Bia e mais 2");
  });

  it("uma reação mostra o nome dela; várias viram uma animação só", () => {
    expect(buildShow([got("Pedro", "fire")])).toMatchObject({ caption: "Pedro te mandou: Pegando fogo" });
    const many = buildShow([got("Pedro", "fire"), got("Pedro", "fire"), got("Bia", "turtle")])!;
    expect(many.caption).toBe("Pedro e Bia te mandaram 3 reações");
    expect(many.reactions.map((r) => r.emoji)).toEqual(["🔥", "🐢"]);
  });

  it("sem reação conhecida não há animação", () => {
    expect(buildShow([])).toBeNull();
    expect(buildShow([got("Pedro", "xyz")])).toBeNull();
  });

  it("o banco aceita todas as reações da tela e só os elogios são públicos", () => {
    const all = reactionGroups.flatMap((g) => g.items.map((r) => r.key));
    for (const k of all) expect(migration.split(`'${k}'`).length - 1).toBeGreaterThanOrEqual(2);
    const praise = reactionGroups.filter((g) => g.isPublic).flatMap((g) => g.items.map((r) => `'${r.key}'`));
    expect(migration).toContain(`r.reaction IN (${praise.join(", ")})`);
  });
});
