/**
 * Montagem do e-mail de um aviso do SprintFlow. Sem dependências, para rodar no Deno
 * (edge function) e nos testes do Vitest.
 */

export const EMAIL_LABEL = "sprintflow_notification";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Link para a tarefa no site publicado (mesma regra do sino). */
export function taskUrl(
  appUrl: string,
  item: { id: string; project_id: string | null; sprint_id: string | null } | null,
  projectType: string | null
) {
  const base = appUrl.replace(/\/+$/, "");
  if (!item?.project_id) return `${base}/dashboard`;
  if (item.sprint_id) return `${base}/sprint-board?project=${item.project_id}&sprint=${item.sprint_id}&task=${item.id}`;
  return projectType === "log"
    ? `${base}/log?project=${item.project_id}&task=${item.id}`
    : `${base}/roadmap?project=${item.project_id}&task=${item.id}`;
}

export function buildNotificationEmail(input: {
  title: string;
  body?: string | null;
  link: string;
  /** Nome de quem recebe, para a saudação. */
  recipientName?: string | null;
}) {
  const subject = input.title.length > 150 ? `${input.title.slice(0, 149)}…` : input.title;
  const hello = input.recipientName ? `Olá, ${input.recipientName}!` : "Olá!";
  const body = input.body?.trim() ?? "";

  const text = [
    hello,
    "",
    input.title,
    ...(body ? ["", body] : []),
    "",
    `Abrir no SprintFlow: ${input.link}`,
    "",
    "Você recebeu este e-mail porque tem um aviso novo no SprintFlow.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Hanken Grotesk',Arial,Helvetica,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e4e4e7;">
        <tr><td style="padding:24px 28px 8px;font-size:20px;font-weight:bold;">
          Sprint<span style="color:#d23d14;">Flow</span>
        </td></tr>
        <tr><td style="padding:8px 28px 0;font-size:15px;color:#52525b;">${escapeHtml(hello)}</td></tr>
        <tr><td style="padding:12px 28px 0;font-size:17px;font-weight:bold;line-height:1.4;">${escapeHtml(input.title)}</td></tr>
        ${
          body
            ? `<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.6;color:#3f3f46;white-space:pre-wrap;">${escapeHtml(body)}</td></tr>`
            : ""
        }
        <tr><td style="padding:24px 28px;">
          <a href="${escapeHtml(input.link)}" style="display:inline-block;background:#d23d14;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 20px;border-radius:8px;">Abrir no SprintFlow</a>
        </td></tr>
        <tr><td style="padding:0 28px 24px;font-size:12px;color:#a1a1aa;">
          Você recebeu este e-mail porque tem um aviso novo no SprintFlow.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}
