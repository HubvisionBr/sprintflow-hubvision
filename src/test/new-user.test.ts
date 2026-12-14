import { describe, expect, it } from "vitest";
import { isValidNewUserEmail, isValidNewUserPassword, normalizeEmail } from "@/lib/new-user";

describe("new-user", () => {
  it("normaliza o e-mail", () => {
    expect(normalizeEmail("  Ana@Empresa.COM ")).toBe("ana@empresa.com");
  });
  it("valida o formato do e-mail", () => {
    expect(isValidNewUserEmail("ana@empresa.com")).toBe(true);
    expect(isValidNewUserEmail("ana@empresa")).toBe(false);
    expect(isValidNewUserEmail("ana empresa@x.com")).toBe(false);
    expect(isValidNewUserEmail("")).toBe(false);
  });
  it("rejeita e-mail de conta aposentada", () => {
    expect(isValidNewUserEmail("old_ana@empresa.com")).toBe(false);
    expect(isValidNewUserEmail(" OLD_ana@empresa.com")).toBe(false);
  });
  it("exige senha com no mínimo 6 caracteres", () => {
    expect(isValidNewUserPassword("12345")).toBe(false);
    expect(isValidNewUserPassword("123456")).toBe(true);
  });
});
