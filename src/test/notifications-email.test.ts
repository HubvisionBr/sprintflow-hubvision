import { describe, expect, it } from "vitest";
import { buildNotificationEmail, taskUrl } from "../../supabase/functions/notifications-email/format";

const app = "https://sprintflow-hubvision.lovable.app/";

describe("link do e-mail", () => {
  it("leva ao quadro da sprint quando a tarefa tem sprint", () => {
    expect(taskUrl(app, { id: "t1", project_id: "p1", sprint_id: "s1" }, null)).toBe(
      "https://sprintflow-hubvision.lovable.app/sprint-board?project=p1&sprint=s1&task=t1"
    );
  });

  it("leva ao Roadmap (backlog) ou ao Diário conforme o projeto", () => {
    expect(taskUrl(app, { id: "t1", project_id: "p1", sprint_id: null }, "standard")).toBe(
      "https://sprintflow-hubvision.lovable.app/roadmap?project=p1&task=t1"
    );
    expect(taskUrl(app, { id: "t1", project_id: "p1", sprint_id: null }, "log")).toBe(
      "https://sprintflow-hubvision.lovable.app/log?project=p1&task=t1"
    );
  });

  it("sem tarefa, leva aos projetos", () => {
    expect(taskUrl(app, null, null)).toBe("https://sprintflow-hubvision.lovable.app/dashboard");
  });
});

describe("conteúdo do e-mail", () => {
  const mail = buildNotificationEmail({
    title: 'Ana depende de você em "Pagamento <PIX>"',
    body: "Motivo: falta liberar a API & o token.",
    link: "https://x.test/roadmap?project=p&task=t",
    recipientName: "Jean",
  });

  it("usa o título do aviso como assunto e cumprimenta pelo nome", () => {
    expect(mail.subject).toBe('Ana depende de você em "Pagamento <PIX>"');
    expect(mail.text).toContain("Olá, Jean!");
    expect(mail.text).toContain("Abrir no SprintFlow: https://x.test/roadmap?project=p&task=t");
  });

  it("escapa o HTML do que as pessoas escreveram", () => {
    expect(mail.html).toContain("Pagamento &lt;PIX&gt;");
    expect(mail.html).toContain("a API &amp; o token");
    expect(mail.html).not.toContain("<PIX>");
  });

  it("corta assuntos muito longos", () => {
    expect(buildNotificationEmail({ title: "x".repeat(300), link: "https://x.test" }).subject).toHaveLength(150);
  });
});
