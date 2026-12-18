import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SendToTestDialog } from "@/components/qa/SendToTestDialog";

const db = vi.hoisted(() => ({ from: vi.fn(), row: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
    from: (...a: unknown[]) => {
      db.from(...a);
      return { select: () => ({ eq: () => ({ single: async () => ({ data: db.row, error: null }) }) }) };
    },
  },
}));

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const answers = () =>
  screen.getAllByRole("textbox").slice(0, 4).forEach((f, i) => fireEvent.change(f, { target: { value: `Resposta número ${i}` } }));

describe("SendToTestDialog com atividade ainda não gravada", () => {
  it("não lê o banco, aproveita o tempo digitado e só confirma com as 4 respostas", async () => {
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: null, title: "Nova", minutes: 45 }} onClose={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(await screen.findByRole("button", { name: /Precisa do QA/ }));
    await screen.findByLabelText(/O que foi feito/);
    const send = screen.getByRole("button", { name: "Enviar para o QA" });
    fireEvent.click(send);
    expect(onConfirm).not.toHaveBeenCalled();

    answers();
    fireEvent.click(send);
    expect(db.from).not.toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledWith({
      status: "testing",
      test_mode: "qa",
      actual_minutes: 45,
      qa_brief: {
        what: "Resposta número 0",
        where: "Resposta número 1",
        steps: "Resposta número 2",
        attention: "Resposta número 3",
      },
    });
  });
});

describe("quem vai testar", () => {
  it("primeiro pergunta; sem escolher, não há botão de enviar", async () => {
    wrap(<SendToTestDialog task={{ id: null, title: "Nova", minutes: 45 }} onClose={() => {}} onConfirm={vi.fn()} />);
    await screen.findByRole("button", { name: /Eu mesmo consigo testar/ });
    expect(screen.queryByRole("button", { name: /Enviar para o QA|Vou testar/ })).toBeNull();
  });

  it("teste próprio: sem perguntas, só o tempo", async () => {
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: null, title: "Nova", minutes: 30 }} onClose={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(await screen.findByRole("button", { name: /Eu mesmo consigo testar/ }));
    expect(screen.queryByLabelText(/O que foi feito/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Vou testar" }));
    expect(onConfirm).toHaveBeenCalledWith({ status: "testing", test_mode: "self", actual_minutes: 30 });
  });

  it("teste próprio sem tempo não sai", async () => {
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: null, title: "Nova" }} onClose={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(await screen.findByRole("button", { name: /Eu mesmo consigo testar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Vou testar" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(/Informe quantos minutos/)).toBeInTheDocument();
  });

  it("reprovada pelo QA volta direto para o QA, sem escolha", async () => {
    db.row = { actual_minutes: 20, qa_brief: null, qa_reject_count: 1, qa_last_reject_reason: "Botão não salva" };
    wrap(<SendToTestDialog task={{ id: "t1", title: "Tela" }} onClose={() => {}} onConfirm={vi.fn()} />);
    await screen.findByText("Botão não salva");
    expect(screen.queryByRole("button", { name: /Eu mesmo consigo testar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Trocar" })).toBeNull();
    expect(screen.getByLabelText(/O que foi corrigido/)).toBeInTheDocument();
  });

  it("passar para o QA: só as 4 perguntas, sem mexer no tempo", async () => {
    db.row = { actual_minutes: 20, qa_brief: null, qa_reject_count: 0, qa_last_reject_reason: null };
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: "t1", title: "Tela" }} handoff onClose={() => {}} onConfirm={onConfirm} />);
    await screen.findByText("Passar para o QA");
    await screen.findByLabelText(/O que foi feito/);
    expect(screen.queryByLabelText(/Tempo total gasto/)).toBeNull();
    answers();
    fireEvent.click(screen.getByRole("button", { name: "Enviar para o QA" }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ status: "testing", test_mode: "qa" }));
    expect(onConfirm.mock.calls[0][0]).not.toHaveProperty("actual_minutes");
  });
});
