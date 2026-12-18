import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompleteTaskDialog } from "@/components/CompleteTaskDialog";
import { SendToTestDialog } from "@/components/qa/SendToTestDialog";
import { ClockToggle } from "@/components/TaskClockHint";
import { clockPrefill, isClockStopped, type TaskClock } from "@/lib/task-clock";

const db = vi.hoisted(() => ({ rpc: vi.fn(), row: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: db.rpc,
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: db.row, error: null }) }) }) }),
  },
}));

const clock = (c: Partial<TaskClock>): TaskClock => ({
  running_since: "2026-12-16T11:00:00Z",
  clock: 60,
  minutes: 60,
  can_control: true,
  measured: false,
  ...c,
});
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const complete = (onConfirm = vi.fn()) => {
  wrap(<CompleteTaskDialog open taskId="t1" taskTitle="Tela" onOpenChange={() => {}} onConfirm={onConfirm} />);
  return { onConfirm, field: screen.getByLabelText("Minutos gastos"), done: screen.getByRole("button", { name: "Concluir tarefa" }) };
};

beforeEach(() => {
  db.rpc.mockReset();
  db.row = { actual_minutes: null, qa_brief: null, qa_reject_count: 0, qa_last_reject_reason: null };
});

describe("concluir com o relógio", () => {
  it("vem preenchido e, sem mexer, deixa o banco fechar a conta", async () => {
    db.rpc.mockResolvedValue({ data: clock({}), error: null });
    const { onConfirm, field, done } = complete();
    await waitFor(() => expect(field).toHaveValue("60"));
    fireEvent.click(done);
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });

  it("corrigido pela pessoa, vale o que ela digitou", async () => {
    db.rpc.mockResolvedValue({ data: clock({}), error: null });
    const { onConfirm, field, done } = complete();
    await waitFor(() => expect(field).toHaveValue("60"));
    fireEvent.change(field, { target: { value: "" } });
    expect(field).toHaveValue("");
    expect(done).toBeDisabled();
    fireEvent.change(field, { target: { value: "25" } });
    fireEvent.click(done);
    expect(onConfirm).toHaveBeenCalledWith(25);
  });

  it("banco sem o relógio continua pedindo os minutos", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    const { onConfirm, field, done } = complete();
    await waitFor(() => expect(db.rpc).toHaveBeenCalled());
    fireEvent.change(field, { target: { value: "40" } });
    fireEvent.click(done);
    expect(onConfirm).toHaveBeenCalledWith(40);
  });
});

describe("enviar para teste com o relógio", () => {
  const answer = async () => {
    if (!screen.queryByLabelText(/O que foi feito/)) fireEvent.click(await screen.findByRole("button", { name: /Precisa do QA/ }));
    await screen.findByLabelText(/O que foi feito/);
    screen.getAllByRole("textbox").slice(0, 4).forEach((f, i) => fireEvent.change(f, { target: { value: `Resposta número ${i}` } }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar para o QA" }));
  };

  it("sem mexer no tempo, não manda os minutos", async () => {
    db.row.actual_minutes = 30;
    db.rpc.mockResolvedValue({ data: clock({ clock: 20, minutes: 50 }), error: null });
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: "t1", title: "Tela", minutes: 30 }} onClose={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(await screen.findByRole("button", { name: /Precisa do QA/ }));
    await screen.findByText(/somado aos 30 min/);
    expect(screen.getByLabelText(/Tempo total gasto/)).toHaveValue("50");
    await answer();
    expect(onConfirm.mock.calls[0][0]).not.toHaveProperty("actual_minutes");
  });

  it("tempo digitado na tela anterior vale mais que o relógio", async () => {
    db.rpc.mockResolvedValue({ data: clock({}), error: null });
    const onConfirm = vi.fn();
    wrap(<SendToTestDialog task={{ id: "t1", title: "Tela", minutes: 45 }} onClose={() => {}} onConfirm={onConfirm} />);
    await answer();
    expect(onConfirm.mock.calls[0][0].actual_minutes).toBe(45);
  });
});

it("preenchimento e selo de relógio parado", () => {
  expect(clockPrefill(null)).toBe("");
  expect(clockPrefill(clock({ clock: 0, minutes: 30 }))).toBe("");
  expect(clockPrefill(clock({}))).toBe("60");
  expect(isClockStopped({ status: "in_progress", clock_started_at: null })).toBe(true);
  expect(isClockStopped({ status: "in_progress" })).toBe(false);
  expect(isClockStopped({ status: "backlog", clock_started_at: null })).toBe(false);
});

describe("pausar e retomar", () => {
  it.each([
    [true, "Pausar", false],
    [false, "Retomar", true],
  ])("contando = %s mostra %s", async (running, label, run) => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    wrap(<ClockToggle taskId="t1" title="Tela" running={running} />);
    fireEvent.click(screen.getByRole("button", { name: `${label} o relógio de Tela` }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith("set_task_clock", { _item_id: "t1", _run: run }));
  });
});
