import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SendToTestDialog } from "@/components/qa/SendToTestDialog";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

describe("SendToTestDialog com atividade ainda não gravada", () => {
  it("não lê o banco, aproveita o tempo digitado e só confirma com as 4 respostas", async () => {
    const onConfirm = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendToTestDialog task={{ id: null, title: "Nova", minutes: 45 }} onClose={() => {}} onConfirm={onConfirm} />
      </QueryClientProvider>
    );
    const fields = [await screen.findByLabelText(/O que foi feito/), ...screen.getAllByRole("textbox").slice(1, 4)];
    const send = screen.getByRole("button", { name: "Enviar para teste" });
    fireEvent.click(send);
    expect(onConfirm).not.toHaveBeenCalled();

    fields.forEach((f, i) => fireEvent.change(f, { target: { value: `Resposta número ${i}` } }));
    fireEvent.click(send);
    expect(from).not.toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledWith({
      status: "testing",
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
