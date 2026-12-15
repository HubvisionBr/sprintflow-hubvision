import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T21:00:00Z`;

vi.mock("@/lib/team-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/team-reports")>()),
  fetchReportRuns: async (limit: number) =>
    [11, 10, 9, 8, 7, 4].slice(0, limit).map((n) => ({
      id: `r${n}`,
      created_at: day(n),
      report_type: "daily",
      trigger: "cron",
      status: "sent",
      error: null,
      recipients: ["5511999990000", "5511988880000"],
      subject: null,
    })),
}));
vi.mock("@/lib/project-owner-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/project-owner-reports")>()),
  fetchOwnerReportRuns: async () => [
    {
      id: "o14",
      created_at: day(14),
      project_id: "p",
      project_name: "HoraPoint",
      trigger: "test",
      status: "sent",
      error: null,
      recipients: ["dono@exemplo.com"],
      subject: null,
      period_label: null,
    },
  ],
}));

const { SendHistory } = await import("@/components/metrics/SendHistory");

describe("SendHistory", () => {
  it("junta as origens do mais novo para o mais antigo e mostra mais quando pedem", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendHistory onOpenReport={() => {}} onOpenOwner={() => {}} />
      </QueryClientProvider>
    );
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent("Resumo para os donos · HoraPoint");
    expect(rows[0]).toHaveTextContent("Teste");
    expect(rows[1]).toHaveTextContent("+55 (11) 99999-0000 e mais 1");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(7));
    expect(screen.queryByRole("button", { name: "Mostrar mais" })).not.toBeInTheDocument();
  });
});
