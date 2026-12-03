import { LineCapStyle, PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import * as assets from "../../supabase/functions/team-reports/pdf-assets";

/**
 * PDF da ata do planning (Admin baixa e compartilha). Mesmo visual do relatório semanal:
 * faixa azul-marinho com a marca da Hubvision, fontes Barlow e corpo claro.
 *
 *   1ª página: faixa "Planning da semana", quatro números (tarefas, pessoas, projetos, horas)
 *              e o objetivo. Se pedido, o resumo e as decisões de cada projeto. Depois, as tarefas por pessoa (com a carga), as sem responsável,
 *              as pendências que voltaram ao backlog e, se pedido, a transcrição completa.
 */

export type PdfTask = { title: string; project: string; minutes: number | null; tag?: string | null };
export type PdfPerson = { name: string; minutes: number; available: number; tasks: PdfTask[] };
/** Resumo e decisões de um projeto da reunião, na ordem da pauta. */
export type PdfNote = { name: string; summary: string; decisions: string[] };

export type PlanningPdfInput = {
  weekLabel: string; // "07/12 a 11/12"
  year: number;
  statusLabel: string; // "Em preparação" / "Em andamento" / "Fechada"
  notes: string | null;
  daysOff: string[]; // ["qua 09/12"]
  people: PdfPerson[];
  unassigned: PdfTask[];
  toBacklog: PdfTask[];
  totals: { tasks: number; people: number; projects: number; minutes: number };
  transcript: string | null;
  /** Resumo e decisões por projeto (vazio = seção fica de fora). */
  meetingNotes?: PdfNote[];
  generatedAt: Date;
};

// A4 em pontos
const W = 595.28;
const H = 841.89;
const M = 44;
const CW = W - M * 2;
const HERO_H = 236;
const STATS_TOP = 200;
const STATS_H = 72;
const SMALL_HERO_H = 82;
const FOOTER_H = 34;
const BODY_END = H - FOOTER_H - 22;

const hex = (h: string): RGB =>
  rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

const C = {
  navy: hex("#060A18"),
  blue: hex("#2563FF"),
  blueLight: hex("#5B8CFF"),
  blueSoft: hex("#E6EDFF"),
  paper: hex("#F3F5FA"),
  white: hex("#FFFFFF"),
  ink: hex("#0B1330"),
  inkMuted: hex("#5A6480"),
  line: hex("#DCE2EE"),
  track: hex("#E3E8F3"),
  onNavyMuted: hex("#A3AEC8"),
  ok: hex("#0B835B"),
  warn: hex("#B7791F"),
  over: hex("#CA2121"),
};

type Fonts = { display: PDFFont; body: PDFFont; bodyBold: PDFFont; light: PDFFont };

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Troca o que a fonte não desenha (emoji, aspas curvas…) por equivalentes simples. */
export function pdfSafe(text: string) {
  return text
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/\t/g, "  ")
    .replace(/[^\u0020-\u007E\u00A1-\u017F\u00B7\u2022]/g, "");
}

export function fmtMinutes(m: number) {
  const t = Math.max(0, Math.round(m));
  if (t < 60) return `${t} min`;
  const h = Math.floor(t / 60);
  const r = t % 60;
  return r ? `${h}h ${r}min` : `${h}h`;
}

/** Quebra o texto em linhas que cabem na largura. */
export function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    const words = para.split(/ +/);
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      // Palavra maior que a linha: corta.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > width) i--;
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

function truncate(text: string, font: PDFFont, size: number, width: number) {
  const t = pdfSafe(text);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  let s = t;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}...`, size) > width) s = s.slice(0, -1);
  return `${s.trimEnd()}...`;
}

function spaced(page: PDFPage, text: string, x: number, y: number, font: PDFFont, size: number, tracking: number, color: RGB) {
  let cx = x;
  for (const ch of text) {
    page.drawText(ch, { x: cx, y, size, font, color });
    cx += font.widthOfTextAtSize(ch, size) + tracking;
  }
  return cx - x;
}

const toneColor = (minutes: number, available: number) => {
  if (available <= 0) return minutes > 0 ? C.over : C.inkMuted;
  const pct = minutes / available;
  return pct > 1 ? C.over : pct > 0.8 ? C.warn : C.ok;
};

export async function renderPlanningPdf(input: PlanningPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Planning da semana ${input.weekLabel}`);
  doc.setAuthor("Time Inovação · Hubvision");
  doc.setCreator("SprintFlow");
  doc.setProducer("SprintFlow");

  const f: Fonts = {
    display: await doc.embedFont(bytes(assets.display)),
    body: await doc.embedFont(bytes(assets.body)),
    bodyBold: await doc.embedFont(bytes(assets.bodyBold)),
    light: await doc.embedFont(bytes(assets.light)),
  };
  const logo = await doc.embedPng(bytes(assets.logo));

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0; // distância do topo

  const newPage = () => {
    page = doc.addPage([W, H]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.paper });
    if (pages.length === 1) {
      hero(page, f, logo, input);
      stats(page, f, input);
      y = STATS_TOP + STATS_H + 24;
    } else {
      smallHero(page, f, logo, input.weekLabel);
      y = SMALL_HERO_H + 26;
    }
  };
  const ensure = (h: number) => {
    if (y + h > BODY_END) newPage();
  };

  newPage();

  // Objetivo e dias sem trabalho
  if (input.notes || input.daysOff.length) {
    const lines = input.notes ? wrap(input.notes, f.body, 11, CW - 28) : [];
    const h = 20 + (input.notes ? 16 + lines.length * 15 : 0) + (input.daysOff.length ? 18 : 0);
    ensure(h);
    page.drawRectangle({ x: M, y: H - y - h, width: CW, height: h, color: C.white, borderColor: C.line, borderWidth: 0.8 });
    page.drawRectangle({ x: M, y: H - y - h, width: 3, height: h, color: C.blue });
    let ty = y + 22;
    if (input.notes) {
      spaced(page, "OBJETIVO DA SEMANA", M + 14, H - ty, f.bodyBold, 8.5, 1.2, C.blue);
      ty += 16;
      for (const l of lines) {
        page.drawText(l, { x: M + 14, y: H - ty, size: 11, font: f.body, color: C.ink });
        ty += 15;
      }
    }
    if (input.daysOff.length) {
      page.drawText(`Sem trabalho: ${input.daysOff.join(", ")}`, { x: M + 14, y: H - ty, size: 9.5, font: f.body, color: C.over });
    }
    y += h + 18;
  }

  const section = (title: string, note: string) => {
    ensure(34 + 40);
    page.drawRectangle({ x: M, y: H - y - 20, width: 3, height: 16, color: C.blue });
    page.drawText(title, { x: M + 12, y: H - y - 17, size: 17, font: f.display, color: C.ink });
    if (note) page.drawText(note, { x: W - M - f.body.widthOfTextAtSize(note, 9), y: H - y - 15, size: 9, font: f.body, color: C.inkMuted });
    y += 34;
  };

  // Resumo e decisões da reunião, projeto por projeto.
  if (input.meetingNotes?.length) {
    section("RESUMO DA REUNIÃO", "resumo e decisões por projeto");
    for (const n of input.meetingNotes) {
      const summary = n.summary ? wrap(n.summary, f.body, 10.5, CW - 28) : [];
      const decisions = n.decisions.map((d) => wrap(d, f.body, 10.5, CW - 44));
      ensure(46);
      page.drawText(truncate(n.name, f.bodyBold, 12.5, CW), { x: M, y: H - y - 14, size: 12.5, font: f.bodyBold, color: C.ink });
      y += 24;
      for (const l of summary) {
        ensure(15);
        page.drawText(l, { x: M + 14, y: H - y - 10.5, size: 10.5, font: f.body, color: C.ink });
        y += 15;
      }
      if (decisions.length) {
        ensure(20 + 15);
        y += summary.length ? 6 : 0;
        spaced(page, "DECISÕES", M + 14, H - y - 9, f.bodyBold, 8.5, 1.2, C.blue);
        y += 16;
        for (const lines of decisions) {
          lines.forEach((l, i) => {
            ensure(15);
            if (i === 0) page.drawCircle({ x: M + 20, y: H - y - 7, size: 2, color: C.blueLight });
            page.drawText(l, { x: M + 30, y: H - y - 10.5, size: 10.5, font: f.body, color: C.ink });
            y += 15;
          });
        }
      }
      y += 14;
    }
    y += 6;
  }

  const taskRow = (t: PdfTask, last: boolean) => {
    const h = 26;
    ensure(h);
    const right = [t.tag, t.minutes != null ? fmtMinutes(t.minutes) : "sem tempo"].filter(Boolean).join("  ·  ");
    const rightW = f.body.widthOfTextAtSize(right, 9);
    const projW = Math.min(150, f.body.widthOfTextAtSize(pdfSafe(t.project), 9));
    page.drawCircle({ x: M + 16, y: H - y - 13, size: 2, color: C.blueLight });
    page.drawText(truncate(t.title, f.bodyBold, 10.5, CW - 44 - rightW - projW - 24), {
      x: M + 26,
      y: H - y - 16.5,
      size: 10.5,
      font: f.bodyBold,
      color: C.ink,
    });
    page.drawText(truncate(t.project, f.body, 9, 150), {
      x: W - M - 14 - rightW - 14 - projW,
      y: H - y - 16,
      size: 9,
      font: f.body,
      color: C.inkMuted,
    });
    page.drawText(right, { x: W - M - 14 - rightW, y: H - y - 16, size: 9, font: f.body, color: C.inkMuted });
    if (!last) page.drawLine({ start: { x: M + 14, y: H - y - h }, end: { x: W - M - 14, y: H - y - h }, thickness: 0.5, color: C.line });
    y += h;
  };

  const personHeader = (p: PdfPerson) => {
    const h = 46;
    ensure(h + 26);
    page.drawRectangle({ x: M, y: H - y - h, width: CW, height: h, color: C.white, borderColor: C.line, borderWidth: 0.8 });
    page.drawText(truncate(p.name, f.bodyBold, 12.5, CW - 200), { x: M + 14, y: H - y - 19, size: 12.5, font: f.bodyBold, color: C.ink });
    const count = `${p.tasks.length} ${p.tasks.length === 1 ? "tarefa" : "tarefas"}`;
    page.drawText(count, { x: M + 14, y: H - y - 34, size: 9, font: f.body, color: C.inkMuted });
    const load = `${fmtMinutes(p.minutes)} de ${fmtMinutes(p.available)}`;
    const color = toneColor(p.minutes, p.available);
    page.drawText(load, { x: W - M - 14 - f.bodyBold.widthOfTextAtSize(load, 11), y: H - y - 19, size: 11, font: f.bodyBold, color });
    const barW = 150;
    const bx = W - M - 14 - barW;
    const by = H - y - 32;
    page.drawLine({ start: { x: bx, y: by }, end: { x: bx + barW, y: by }, thickness: 5, color: C.track, lineCap: LineCapStyle.Round });
    const pct = p.available > 0 ? Math.min(1, p.minutes / p.available) : p.minutes > 0 ? 1 : 0;
    if (pct > 0.02) {
      page.drawLine({ start: { x: bx, y: by }, end: { x: bx + barW * pct, y: by }, thickness: 5, color, lineCap: LineCapStyle.Round });
    }
    y += h;
  };

  const taskBox = (tasks: PdfTask[]) => {
    ensure(26);
    page.drawLine({ start: { x: M, y: H - y }, end: { x: W - M, y: H - y }, thickness: 0.8, color: C.line });
    // Fundo branco das linhas, desenhado por página conforme as linhas entram.
    tasks.forEach((t, i) => {
      ensure(26);
      page.drawRectangle({ x: M, y: H - y - 26, width: CW, height: 26, color: C.white });
      page.drawLine({ start: { x: M, y: H - y }, end: { x: M, y: H - y - 26 }, thickness: 0.8, color: C.line });
      page.drawLine({ start: { x: W - M, y: H - y }, end: { x: W - M, y: H - y - 26 }, thickness: 0.8, color: C.line });
      taskRow(t, i === tasks.length - 1);
    });
    page.drawLine({ start: { x: M, y: H - y }, end: { x: W - M, y: H - y }, thickness: 0.8, color: C.line });
    y += 14;
  };

  if (input.people.length) {
    section("TAREFAS POR PESSOA", "horas estimadas / disponíveis na semana");
    for (const p of input.people) {
      personHeader(p);
      if (p.tasks.length) taskBox(p.tasks);
      else y += 14;
    }
  }
  if (input.unassigned.length) {
    section("SEM RESPONSÁVEL", `${input.unassigned.length} a definir`);
    taskBox(input.unassigned);
  }
  if (input.toBacklog.length) {
    section("VOLTARAM AO BACKLOG", "pendências da semana anterior");
    taskBox(input.toBacklog);
  }
  if (!input.people.length && !input.unassigned.length) {
    ensure(60);
    page.drawText("Nenhuma atividade neste planning.", { x: M, y: H - y - 20, size: 12, font: f.body, color: C.inkMuted });
    y += 40;
  }

  if (input.transcript) {
    section("TRANSCRIÇÃO DA REUNIÃO", "");
    for (const line of wrap(input.transcript, f.body, 9, CW)) {
      ensure(12.5);
      page.drawText(line, { x: M, y: H - y - 9, size: 9, font: f.body, color: C.ink });
      y += 12.5;
    }
  }

  const g = input.generatedAt;
  const two = (n: number) => String(n).padStart(2, "0");
  const generated = `Gerado pelo SprintFlow em ${two(g.getDate())}/${two(g.getMonth() + 1)}/${g.getFullYear()} às ${two(g.getHours())}:${two(g.getMinutes())}`;
  pages.forEach((p, i) => footer(p, f, generated, pages.length > 1 ? `${i + 1}/${pages.length}` : null));

  return await doc.save();
}

function rings(page: PDFPage, bandH: number, scale = 1) {
  const cx = W + 24 * scale;
  const cy = H + 10 * scale;
  page.drawCircle({ x: cx, y: cy, size: 120 * scale, borderColor: C.blue, borderWidth: 40 * scale });
  page.drawCircle({ x: cx, y: cy, size: 92 * scale, borderColor: C.blueLight, borderWidth: 2.5, borderOpacity: 0.35 });
  if (scale < 1) return;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      page.drawCircle({ x: W - 150 + c * 11, y: H - bandH + 60 + r * 11, size: 1.1, color: C.blueLight, opacity: 0.5 });
    }
  }
}

function brand(page: PDFPage, f: Fonts, logo: PDFImage, top: number, h: number) {
  const w = (logo.width / logo.height) * h;
  page.drawImage(logo, { x: M, y: H - top - h, width: w, height: h });
  spaced(page, "HUBVISION", M + w + 14, H - top - h / 2 - h * 0.14, f.light, h * 0.4, h * 0.16, C.white);
}

function hero(page: PDFPage, f: Fonts, logo: PDFImage, input: PlanningPdfInput) {
  page.drawRectangle({ x: 0, y: H - HERO_H, width: W, height: HERO_H, color: C.navy });
  rings(page, HERO_H);
  brand(page, f, logo, 36, 24);
  const eyebrowY = H - 94;
  page.drawRectangle({ x: M, y: eyebrowY + 3, width: 22, height: 2.2, color: C.blue });
  spaced(page, "TIME INOVAÇÃO", M + 32, eyebrowY, f.bodyBold, 12, 2.2, C.blueLight);
  page.drawText("PLANNING DA SEMANA", { x: M, y: H - 140, size: 44, font: f.display, color: C.white });
  page.drawText(`${input.weekLabel} de ${input.year}  ·  ${input.statusLabel}`, {
    x: M,
    y: H - 166,
    size: 12.5,
    font: f.body,
    color: C.onNavyMuted,
  });
}

function smallHero(page: PDFPage, f: Fonts, logo: PDFImage, weekLabel: string) {
  page.drawRectangle({ x: 0, y: H - SMALL_HERO_H, width: W, height: SMALL_HERO_H, color: C.navy });
  rings(page, SMALL_HERO_H, 0.55);
  brand(page, f, logo, 20, 16);
  const w = spaced(page, "TIME INOVAÇÃO", M, H - 62, f.bodyBold, 10, 1.6, C.blueLight);
  page.drawText(`·  Planning da semana  ·  ${weekLabel}  ·  continuação`, { x: M + w + 8, y: H - 62, size: 10, font: f.body, color: C.onNavyMuted });
}

function stats(page: PDFPage, f: Fonts, input: PlanningPdfInput) {
  const gap = 10;
  const w = (CW - gap * 3) / 4;
  const items = [
    { v: String(input.totals.tasks), l: input.totals.tasks === 1 ? "tarefa" : "tarefas" },
    { v: String(input.totals.people), l: input.totals.people === 1 ? "pessoa" : "pessoas" },
    { v: String(input.totals.projects), l: input.totals.projects === 1 ? "projeto" : "projetos" },
    { v: fmtMinutes(input.totals.minutes), l: "estimadas" },
  ];
  items.forEach((it, i) => {
    const x = M + i * (w + gap);
    page.drawRectangle({ x, y: H - STATS_TOP - STATS_H, width: w, height: STATS_H, color: C.white, borderColor: C.line, borderWidth: 0.8 });
    page.drawText(it.v, { x: x + 14, y: H - STATS_TOP - 38, size: 24, font: f.display, color: C.ink });
    page.drawText(it.l, { x: x + 14, y: H - STATS_TOP - 56, size: 9.5, font: f.body, color: C.inkMuted });
  });
}

function footer(page: PDFPage, f: Fonts, generated: string, pageLabel: string | null) {
  page.drawRectangle({ x: 0, y: 0, width: W, height: FOOTER_H, color: C.navy });
  const y = FOOTER_H / 2 - 3;
  spaced(page, "TIME INOVAÇÃO  ·  HUBVISION", M, y, f.bodyBold, 8, 1.3, C.white);
  const right = pageLabel ? `${generated}   ·   ${pageLabel}` : generated;
  page.drawText(right, { x: W - M - f.body.widthOfTextAtSize(right, 8), y, size: 8, font: f.body, color: C.onNavyMuted });
}
