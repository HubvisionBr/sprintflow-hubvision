import { describe, expect, it } from "vitest";
import { matchesPerson } from "@/lib/person-filter";

describe("matchesPerson", () => {
  it("all deixa passar qualquer um", () => {
    expect(matchesPerson(null, "all", "u1")).toBe(true);
    expect(matchesPerson("u2", "all", "u1")).toBe(true);
  });
  it("me só aceita o usuário atual", () => {
    expect(matchesPerson("u1", "me", "u1")).toBe(true);
    expect(matchesPerson("u2", "me", "u1")).toBe(false);
    expect(matchesPerson(null, "me", "u1")).toBe(false);
    expect(matchesPerson("u1", "me", null)).toBe(false);
  });
  it("none só aceita sem responsável", () => {
    expect(matchesPerson(null, "none", "u1")).toBe(true);
    expect(matchesPerson(undefined, "none", "u1")).toBe(true);
    expect(matchesPerson("u2", "none", "u1")).toBe(false);
  });
  it("um id aceita só aquela pessoa", () => {
    expect(matchesPerson("u2", "u2", "u1")).toBe(true);
    expect(matchesPerson("u3", "u2", "u1")).toBe(false);
    expect(matchesPerson(null, "u2", "u1")).toBe(false);
  });
});
