import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReportSettingsDialog } from "@/components/metrics/ReportSettingsDialog";
import type { ReportSettings } from "@/lib/team-reports";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const daily: ReportSettings = {
  report_type: "daily",
  enabled: false,
  send_hour: 18,
  weekdays: [1, 2, 3, 4, 5],
  recipients: ["5511999990000"],
  whatsapp_target: null,
  webhook_url: "https://n8n.exemplo.com/webhook/x",
  webhook_secret: null,
  message_text: null,
  weekly_content: null,
  updated_at: "2026-11-04T00:00:00Z",
  updated_by: null,
};

const open = (settings: ReportSettings) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReportSettingsDialog settings={settings} onClose={() => {}} onPreview={() => {}} />
    </QueryClientProvider>
  );

describe("ReportSettingsDialog", () => {
  it("diário: avisa número inválido e libera o Salvar só quando muda", () => {
    open(daily);
    const field = screen.getByLabelText("WhatsApp dos gestores");
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(field).toHaveValue("+55 (11) 99999-0000");
    expect(save).toBeDisabled();

    fireEvent.change(field, { target: { value: "+55 (11) 99999-0000\n9999" } });
    expect(screen.getByText("Não parece número de WhatsApp: 9999")).toBeInTheDocument();

    fireEvent.change(field, { target: { value: "(11) 99999-0000\n(21) 98888-7777" } });
    expect(save).toBeEnabled();
  });

  it("a parte técnica fica recolhida, e abre sozinha quando falta algo nela", () => {
    const { unmount } = open(daily);
    expect(screen.queryByLabelText("Webhook do n8n")).not.toBeInTheDocument();
    unmount();

    open({ ...daily, report_type: "weekly" });
    expect(screen.getByLabelText("Grupo do WhatsApp")).toBeInTheDocument();
  });
});
