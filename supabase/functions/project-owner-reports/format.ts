/**
 * Partes puras da edge function project-owner-reports: classificação do que andou no
 * projeto e montagem do e-mail (assunto, HTML e texto) para o dono. Sem dependência do
 * Deno, para os testes do Vitest importarem direto.
 *
 * Regras (período = dias inteiros de Brasília, `end` exclusivo, ver dailyPeriod):
 *   * Concluídas        → hoje em Concluído e a última ida para Concluído caiu no período.
 *   * Entregues p/ teste → hoje em Testando e entrou em Testando no período. As que já
 *                          estavam em Testando antes viram só a linha "N em validação no total".
 *   * Em andamento      → hoje em Fazendo. "(começou no período)" quando entrou em Fazendo no
 *                          período e NÃO veio de Testando (tarefa que voltou do teste não
 *                          "começou"; e nunca aparece como reprovada: é assunto interno).
 *   * Impedidas         → hoje em Impedida, com o motivo do impedimento aberto.
 *   * Próximas          → "A fazer" na sprint atual (máx. NEXT_LIMIT, depois "+N").
 *   * Progresso         → tarefas da sprint atual; Testando vale metade (pctWithTesting).
 *   * Movimento         → qualquer troca de status (criação inclusive) no período.
 * Sem horas e sem links para o app.
 */
import { IMPEDIMENT_LABELS, fmtRange, pctWithTesting, plural } from "../team-reports/format.ts";

export { dailyPeriod } from "../team-reports/format.ts";

export const NEXT_LIMIT = 8;

export type OwnerItem = {
  id: string;
  title: string;
  status: string;
  kind?: string | null;
  sprint_id?: string | null;
};

/** Troca de status (roadmap_item_activity: created / status_change). */
export type OwnerStatusEvent = { item_id: string; at: string; from: string | null; to: string | null };

export type OwnerLine = { title: string; note?: string };

export type OwnerSections = {
  hasMovement: boolean;
  progress: { done: number; total: number; pct: number } | null;
  done: OwnerLine[];
  testing: OwnerLine[];
  /** Itens em validação que já estavam lá antes do período. */
  testingOlder: number;
  inProgress: OwnerLine[];
  blocked: OwnerLine[];
  next: OwnerLine[];
  nextMore: number;
};

const lineTitle = (it: OwnerItem) => (it.kind === "bug" ? `Bug: ${it.title}` : it.title);

const byTitle = (a: OwnerLine, b: OwnerLine) => a.title.localeCompare(b.title, "pt-BR");

export function classifyOwnerItems(input: {
  items: OwnerItem[];
  events: OwnerStatusEvent[];
  period: { start: Date; end: Date };
  currentSprintId: string | null;
  /** item_id -> categoria do impedimento aberto (task_impediments.category). */
  impediments?: Map<string, string> | Record<string, string>;
}): OwnerSections {
  const { items, period } = input;
  const startMs = period.start.getTime();
  const endMs = period.end.getTime();
  const ids = new Set(items.map((i) => i.id));
  const imp = input.impediments instanceof Map ? input.impediments : new Map(Object.entries(input.impediments ?? {}));

  const sorted = input.events
    .filter((e) => ids.has(e.item_id))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const inPeriod = (e: OwnerStatusEvent) => {
    const t = new Date(e.at).getTime();
    return t >= startMs && t < endMs;
  };

  const lastDoneAt = new Map<string, number>();
  const enteredTesting = new Set<string>();
  const startedDoing = new Set<string>();
  for (const e of sorted) {
    if (e.to === "done") lastDoneAt.set(e.item_id, new Date(e.at).getTime());
    if (!inPeriod(e)) continue;
    if (e.to === "testing") enteredTesting.add(e.item_id);
    if (e.to === "in_progress" && e.from !== "testing") startedDoing.add(e.item_id);
  }

  const hasMovement = sorted.some(inPeriod);

  const done: OwnerLine[] = [];
  const testing: OwnerLine[] = [];
  const inProgress: OwnerLine[] = [];
  const blocked: OwnerLine[] = [];
  const nextAll: OwnerLine[] = [];
  let testingTotal = 0;
  let sprintTotal = 0;
  let sprintDone = 0;
  let sprintTesting = 0;

  for (const it of items) {
    const inSprint = !!input.currentSprintId && it.sprint_id === input.currentSprintId;
    if (inSprint) {
      sprintTotal++;
      if (it.status === "done") sprintDone++;
      if (it.status === "testing") sprintTesting++;
    }
    const title = lineTitle(it);
    switch (it.status) {
      case "done": {
        const at = lastDoneAt.get(it.id);
        if (at != null && at >= startMs && at < endMs) done.push({ title });
        break;
      }
      case "testing":
        testingTotal++;
        if (enteredTesting.has(it.id)) testing.push({ title, note: "em validação" });
        break;
      case "in_progress":
        inProgress.push({ title, note: startedDoing.has(it.id) ? "começou no período" : undefined });
        break;
      case "blocked": {
        const cat = imp.get(it.id);
        const label = cat ? IMPEDIMENT_LABELS[cat] : null;
        blocked.push({ title, note: label ? label.toLowerCase() : undefined });
        break;
      }
      // "A fazer" é gravado como "backlog" (todo fica por garantia).
      case "backlog":
      case "todo":
        if (inSprint) nextAll.push({ title });
        break;
    }
  }

  done.sort(byTitle);
  testing.sort(byTitle);
  inProgress.sort(byTitle);
  blocked.sort(byTitle);

  return {
    hasMovement,
    progress: sprintTotal
      ? { done: sprintDone, total: sprintTotal, pct: pctWithTesting(sprintDone, sprintTesting, sprintTotal) }
      : null,
    done,
    testing,
    testingOlder: testingTotal - testing.length,
    inProgress,
    blocked,
    next: nextAll.slice(0, NEXT_LIMIT),
    nextMore: Math.max(0, nextAll.length - NEXT_LIMIT),
  };
}

// ------------------------------------------------------------
// E-mail
// ------------------------------------------------------------

export const OWNER_EMAIL_KIND = "sprintflow_project_owner_report";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const withNote = (l: OwnerLine) => (l.note ? `${l.title} (${l.note})` : l.title);

export function buildOwnerReportEmail(input: {
  projectName: string;
  period: { start: Date; end: Date };
  recipientName?: string | null;
  sections: OwnerSections;
}) {
  const { projectName, sections: s } = input;
  const label = fmtRange(input.period.start, input.period.end);
  const subject = `${projectName} · Resumo de ${label}`;
  const hello = input.recipientName?.trim() ? `Olá, ${input.recipientName.trim()}!` : "Olá!";
  const footer = `Você recebe este resumo porque é responsável pelo projeto ${projectName} junto à HubVision.`;
  const empty = !s.hasMovement;

  type Block = { title: string; lines: string[] };
  const blocks: Block[] = [];
  const intro = empty
    ? `Nada se movimentou no projeto ${projectName} em ${label}.`
    : `Veja o que andou no projeto ${projectName} em ${label}.`;

  if (s.progress) {
    blocks.push({
      title: "Progresso da sprint",
      lines: [`${s.progress.pct}% · ${s.progress.done} de ${s.progress.total} concluídas`],
    });
  }
  if (s.done.length) blocks.push({ title: "Concluídas", lines: s.done.map(withNote) });
  if (s.testing.length || s.testingOlder) {
    const lines = s.testing.map(withNote);
    if (s.testingOlder) lines.push(`${s.testingOlder} em validação no total (de períodos anteriores)`);
    blocks.push({ title: "Entregues para teste", lines });
  }
  if (s.inProgress.length) blocks.push({ title: "Em andamento", lines: s.inProgress.map(withNote) });
  if (s.blocked.length) blocks.push({ title: "Impedidas", lines: s.blocked.map(withNote) });
  if (s.next.length) {
    const lines = s.next.map(withNote);
    if (s.nextMore) lines.push(`e mais ${plural(s.nextMore, "atividade", "atividades")}`);
    blocks.push({ title: "Próximas", lines });
  }

  const text = [
    hello,
    "",
    intro,
    ...blocks.flatMap((b) => ["", b.title, ...b.lines.map((l) => (b.title === "Progresso da sprint" ? l : `- ${l}`))]),
    "",
    footer,
  ].join("\n");

  const blocksHtml = blocks
    .map((b) => {
      const body =
        b.title === "Progresso da sprint"
          ? `<div style="font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(b.lines[0])}</div>`
          : `<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;color:#3f3f46;">${b.lines
              .map((l) => `<li>${escapeHtml(l)}</li>`)
              .join("")}</ul>`;
      return `<tr><td style="padding:16px 28px 0;">
          <div style="font-size:13px;font-weight:bold;color:#d23d14;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">${escapeHtml(b.title)}</div>
          ${body}
        </td></tr>`;
    })
    .join("\n        ");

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
        <tr><td style="padding:12px 28px 0;font-size:17px;font-weight:bold;line-height:1.4;">${escapeHtml(subject)}</td></tr>
        <tr><td style="padding:8px 28px 0;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(intro)}</td></tr>
        ${blocksHtml}
        <tr><td style="padding:24px 28px;font-size:12px;color:#a1a1aa;">
          ${escapeHtml(footer)}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html, text, empty, label };
}
