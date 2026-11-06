import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportPreviewDialog } from "@/components/metrics/ReportPreviewDialog";

describe("ReportPreviewDialog com PDF", () => {
  beforeEach(() => {
    // jsdom não tem URL.createObjectURL
    URL.createObjectURL = vi.fn(() => "blob:pdf-de-teste");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it("mostra o PDF, o botão de baixar e a legenda que vai no WhatsApp", () => {
    render(
      <ReportPreviewDialog
        open
        onOpenChange={() => {}}
        loading={false}
        content={{
          title: "Pré-visualização · Relatório semanal",
          subject: "Time Inovação · Acompanhamento semanal · 31/10 a 06/11",
          text: "*Time Inovação · Semana 31/10 a 06/11*",
          html: null,
          document: {
            file_name: "Time-Inovacao-Acompanhamento-31-10-a-06-11.pdf",
            mimetype: "application/pdf",
            base64: btoa("%PDF-1.7 teste"),
            caption: "*Time Inovação · Acompanhamento semanal*",
          },
        }}
      />
    );
    expect(screen.getByTitle("Pré-visualização do PDF").getAttribute("src")).toContain("blob:pdf-de-teste");
    const link = screen.getByRole("link", { name: /baixar pdf/i });
    expect(link.getAttribute("download")).toBe("Time-Inovacao-Acompanhamento-31-10-a-06-11.pdf");
    expect(screen.getByText("*Time Inovação · Acompanhamento semanal*")).toBeTruthy();
  });

  it("sem PDF continua mostrando o texto (diário)", () => {
    render(
      <ReportPreviewDialog
        open
        onOpenChange={() => {}}
        loading={false}
        content={{ title: "Resumo diário", subject: null, text: "Resumo do dia", html: null }}
      />
    );
    expect(screen.queryByTitle("Pré-visualização do PDF")).toBeNull();
    expect(screen.getByText("Resumo do dia")).toBeTruthy();
  });
});
