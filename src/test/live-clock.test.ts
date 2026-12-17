import { describe, expect, it } from "vitest";
import { liveByPerson, type LiveClock } from "@/lib/live-clock";

const clock = (id: string, name: string, running_since: string | null, minutes = 0) =>
  ({ id, title: id, user_id: name, name, avatar_url: null, running_since, minutes }) as LiveClock;

describe("relógio ao vivo", () => {
  it("separa contando e parado por pessoa; quem está contando vem primeiro", () => {
    const people = liveByPerson([
      clock("a", "Ana", null, 10),
      clock("b", "Bia", "2026-12-17T12:00:00+00:00", 30),
      clock("c", "Bia", "2026-12-17T15:00:00+00:00", 5),
      clock("d", "Bia", null),
      clock("e", "Ana", null, 60),
    ]);
    expect(people.map((p) => [p.name, p.running.map((c) => c.id).join(""), p.stopped.map((c) => c.id).join("")])).toEqual([
      ["Bia", "cb", "d"],
      ["Ana", "", "ea"],
    ]);
    expect(liveByPerson([])).toEqual([]);
  });
});
