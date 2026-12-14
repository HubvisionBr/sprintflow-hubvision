import { describe, expect, it } from "vitest";
import { validateRecipients } from "@/lib/project-owner-reports";

describe("validateRecipients", () => {
  it("limpa espaços e ignora linhas vazias", () => {
    const r = validateRecipients([
      { name: "  Ana ", email: " ana@empresa.com " },
      { name: "", email: "" },
    ]);
    expect(r.error).toBeNull();
    expect(r.valid).toEqual([{ name: "Ana", email: "ana@empresa.com" }]);
  });

  it("aceita sem nome", () => {
    expect(validateRecipients([{ name: "", email: "a@b.com" }]).valid).toHaveLength(1);
  });

  it("rejeita e-mail inválido ou faltando", () => {
    expect(validateRecipients([{ name: "Ana", email: "ana@" }]).error).toMatch(/inválido/);
    expect(validateRecipients([{ name: "Ana", email: "" }]).error).toMatch(/e-mail/i);
  });

  it("tira repetidos sem diferenciar maiúsculas", () => {
    const r = validateRecipients([
      { name: "Ana", email: "Ana@Empresa.com" },
      { name: "Ana 2", email: "ana@empresa.com" },
    ]);
    expect(r.valid).toEqual([{ name: "Ana", email: "Ana@Empresa.com" }]);
  });

  it("limita a 10", () => {
    const list = Array.from({ length: 11 }, (_, i) => ({ name: "", email: `p${i}@x.com` }));
    expect(validateRecipients(list).error).toMatch(/10/);
    expect(validateRecipients(list.slice(0, 10)).error).toBeNull();
  });
});
