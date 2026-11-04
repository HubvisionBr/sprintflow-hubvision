import { describe, expect, it } from "vitest";
import { profileInitials, profileLabel } from "@/hooks/useProfiles";
import { personName } from "@/lib/team-metrics";
import { personName as reportPersonName } from "../../supabase/functions/team-reports/format";

describe("profileLabel", () => {
  it("usa o apelido quando existe", () => {
    expect(profileLabel({ email: "pedrosddutra@gmail.com", display_name: "Pedrão" })).toBe("Pedrão");
  });

  it("cai para o e-mail sem apelido (ou com apelido em branco)", () => {
    expect(profileLabel({ email: "pedrosddutra@gmail.com", display_name: null })).toBe("pedrosddutra@gmail.com");
    expect(profileLabel({ email: "pedrosddutra@gmail.com", display_name: "   " })).toBe("pedrosddutra@gmail.com");
    expect(profileLabel(null)).toBe("Desconhecido");
  });
});

describe("profileInitials", () => {
  it("duas palavras → primeira letra de cada", () => {
    expect(profileInitials("Pedro Dutra")).toBe("PD");
    expect(profileInitials("lucas.silva@empresa.com")).toBe("LS");
  });

  it("uma palavra → duas primeiras letras", () => {
    expect(profileInitials("pedrosddutra@gmail.com")).toBe("PE");
    expect(profileInitials("Alcione")).toBe("AL");
    expect(profileInitials("")).toBe("?");
  });
});

describe("personName (métricas e relatório)", () => {
  it("apelido aparece do jeito que a pessoa escreveu", () => {
    expect(personName("Pedrão")).toBe("Pedrão");
    expect(reportPersonName("Lu Sivini")).toBe("Lu Sivini");
  });

  it("e-mail continua virando nome", () => {
    expect(personName("lucas.silva@empresa.com")).toBe("Lucas Silva");
    expect(reportPersonName("pedrolimab26@gmail.com")).toBe("Pedrolimab26");
  });
});
