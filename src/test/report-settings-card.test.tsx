import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReportSettingsCard } from "@/components/metrics/ReportSettingsCard";
import type { ReportSettings } from "@/lib/team-reports";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const daily: ReportSettings = {
  report_type: "daily",
  enabled: false,
  send_hour: 8,
  weekdays: [1, 2, 3, 4, 5],
  recipients: ["5511999990000"],
  whatsapp_target: null,
  webhook_url: null,
  webhook_secret: null,
  message_text: null,
  weekly_content: null,
  updated_at: "2026-11-04T00:00:00Z",
  updated_by: null,
};

const renderCard = (settings: ReportSettings) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReportSettingsCard settings={settings} onPreview={() => {}} />
    </QueryClientProvider>
  );

describe("ReportSettingsCard (diário)", () => {
  it("mostra o canal WhatsApp privado e os números formatados", () => {
    renderCard(daily);
    expect(screen.getByText("WhatsApp privado")).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp dos gestores")).toHaveValue("+55 (11) 99999-0000");
  });

  it("avisa número inválido e libera o Salvar só quando muda", () => {
    renderCard(daily);
    const save = screen.getByRole("button", { name: /salvar/i });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText("WhatsApp dos gestores"), {
      target: { value: "+55 (11) 99999-0000\n9999" },
    });
    expect(screen.getByText("Não parece número de WhatsApp: 9999")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("WhatsApp dos gestores"), {
      target: { value: "(11) 99999-0000\n(21) 98888-7777" },
    });
    expect(save).toBeEnabled();
  });
});

describe("ReportSettingsCard (mensagem personalizada)", () => {
  const custom: ReportSettings = {
    ...daily,
    report_type: "custom",
    send_hour: 17,
    weekdays: [5],
    recipients: [],
    whatsapp_target: null,
    message_text: "Bom fim de semana!",
  };

  const renderCustom = (suggestedGroup?: string) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReportSettingsCard settings={custom} onPreview={() => {}} suggestedGroup={suggestedGroup} />
      </QueryClientProvider>
    );

  it("mostra a mensagem salva e libera o Salvar quando o texto muda", () => {
    renderCustom();
    const save = screen.getByRole("button", { name: /salvar/i });
    expect(screen.getByLabelText("Mensagem")).toHaveValue("Bom fim de semana!");
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Mensagem"), { target: { value: "Reunião às 9h na segunda." } });
    expect(save).toBeEnabled();
  });

  it("preenche o grupo do semanal com um clique", () => {
    renderCustom("120363000000000000@g.us");
    fireEvent.click(screen.getByRole("button", { name: "Usar o grupo do semanal" }));
    expect(screen.getByLabelText("Grupo do WhatsApp")).toHaveValue("120363000000000000@g.us");
  });
});
