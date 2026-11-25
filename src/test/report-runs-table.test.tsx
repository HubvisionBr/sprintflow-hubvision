import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const fetchPage = vi.fn(async (page: number) => {
  const rows = Array.from({ length: page < 2 ? 10 : 3 }, (_, i) => ({
    id: `run-${page}-${i}`,
    created_at: "2026-11-20T20:00:00Z",
    report_type: "weekly",
    trigger: "cron",
    status: "sent",
    error: null,
    recipients: ["120363000000000000@g.us"],
    subject: `Envio ${page * 10 + i + 1}`,
  }));
  return { rows, total: 23 };
});

vi.mock("@/lib/team-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/team-reports")>()),
  fetchReportRunsPage: (page: number) => fetchPage(page),
}));

const { ReportRunsTable } = await import("@/components/metrics/ReportRunsTable");

describe("ReportRunsTable", () => {
  it("pagina no servidor e pré-carrega a próxima página", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReportRunsTable onOpen={() => {}} />
      </QueryClientProvider>
    );

    expect(await screen.findByText("1–10 de 23")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Página anterior")).toBeDisabled();
    // A página 2 já foi pedida antes do clique.
    expect(fetchPage).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByLabelText("Próxima página"));
    expect(await screen.findByText("11–20 de 23")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Próxima página"));
    expect(await screen.findByText("21–23 de 23")).toBeInTheDocument();
    expect(screen.getByLabelText("Próxima página")).toBeDisabled();
  });
});
