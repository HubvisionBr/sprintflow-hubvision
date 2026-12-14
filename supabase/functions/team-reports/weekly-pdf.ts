import {
  LineCapStyle,
  PDFDocument,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";
import * as assets from "./pdf-assets.ts";
import { fmtDate, fmtDateTime, local, plural } from "./format.ts";

/**
 * PDF do relatório semanal de acompanhamento do Time Inovação (vai para o grupo geral).
 * Cores e marca da Hubvision: faixa azul-marinho no topo, destaques em azul, corpo claro
 * para ler bem no celular. Mostra o progresso (%) da sprint da semana de cada projeto
 * marcado (Testando vale metade, como no app) e quantas entregas houve na semana.
 *
 *   1ª página: faixa com Time Inovação + semana, três números (progresso médio, projetos
 *              acompanhados, entregas na semana), depois "Em andamento" e "Concluídos".
 *              Projetos marcados sem sprint na semana aparecem só pelo nome, numa nota.
 *   Demais:    faixa curta e a continuação da lista.
 *   Por último, se houver: "Principais entregas", o texto complementar digitado na tela
 *   Métricas (cada linha "Título: descrição" vira um item).
 */

export type WeeklyPdfProject = { name: string; pct: number; deliveries: number; sentToTest?: number };

export type WeeklyPdfInput = {
  periodStart: Date;
  periodEnd: Date;
  generatedAt: Date;
  /** Número da semana no ano (ISO), para "Semana 45". */
  weekNumber?: number | null;
  projects: WeeklyPdfProject[];
  /** Projetos marcados sem sprint no período: fora do %, só o nome. */
  withoutSprint?: string[];
  /** Texto complementar (report_settings.message_text do semanal), opcional. */
  highlights?: string | null;
};

export type Highlight = { title: string; text: string };

/**
 * "Principais entregas": a 1ª linha sem ":" vira o título da seção; cada linha
 * "Título: descrição" vira um item (linha sem ":" entra só como descrição).
 */
export function parseHighlights(raw: string | null | undefined) {
  const lines = (raw ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);
  let title = "PRINCIPAIS ENTREGAS";
  if (lines.length && !lines[0].includes(":")) title = lines.shift()!.toLocaleUpperCase("pt-BR");
  const items: Highlight[] = lines.map((l) => {
    const i = l.indexOf(":");
    return i > 0 && i < 60
      ? { title: l.slice(0, i).trim(), text: l.slice(i + 1).trim() }
      : { title: "", text: l };
  });
  return { title, items };
}

// A4 em pontos
const W = 595.28;
const H = 841.89;
const M = 44;
const CONTENT_W = W - M * 2;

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
};

type Fonts = { display: PDFFont; body: PDFFont; bodyBold: PDFFont; light: PDFFont };

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** PDF → base64 (em pedaços, para não estourar a pilha com arquivos grandes). */
export function toBase64(data: Uint8Array) {
  let bin = "";
  for (let i = 0; i < data.length; i += 0x8000) {
    bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// ------------------------------------------------------------
// Montagem
// ------------------------------------------------------------

const HERO_H = 282; // faixa azul da 1ª página
const STATS_TOP = 242; // cards de números, metade dentro da faixa
const STATS_H = 84;
const FIRST_BODY = STATS_TOP + STATS_H + 26;
const SMALL_HERO_H = 92; // faixa das páginas seguintes
const NEXT_BODY = SMALL_HERO_H + 30;
const FOOTER_H = 34;
const BODY_END = H - FOOTER_H - 22;

const SECTION_H = 34;
const ROW_H = 48;
const ROW_GAP = 6;
const CHIP_H = 26;
const CHIP_GAP = 8;
const HL_TITLE = 12; // título do item
const HL_SIZE = 10.5; // descrição
const HL_LH = 14;
const HL_PAD = 12;
const HL_TEXT_X = 30; // recuo depois da bolinha
const NOTE_SIZE = 10;
const NOTE_LH = 13;

export type Block =
  | { kind: "section"; title: string; note: string; h: number }
  | { kind: "row"; project: WeeklyPdfProject; h: number }
  | { kind: "chips"; projects: WeeklyPdfProject[]; h: number }
  | { kind: "highlight"; title: string; lines: string[]; h: number }
  | { kind: "note"; lines: string[]; h: number }
  | { kind: "empty"; h: number };

/** Em andamento: do mais avançado para o menos. Concluídos: em ordem alfabética. */
export function splitProjects(projects: WeeklyPdfProject[]) {
  const open = projects
    .filter((p) => p.pct < 100)
    .sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name, "pt-BR"));
  const done = projects.filter((p) => p.pct >= 100).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return { open, done };
}

/** Distribui os blocos nas páginas; um título de seção nunca fica sozinho no pé da página. */
export function layout(blocks: Block[]) {
  const pages: Block[][] = [[]];
  let y = FIRST_BODY;
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    const need = b.kind === "section" && next ? b.h + next.h : b.h;
    if (y + need > BODY_END && pages[pages.length - 1].length) {
      pages.push([]);
      y = NEXT_BODY;
    }
    pages[pages.length - 1].push(b);
    y += b.h;
  });
  return pages;
}

export async function renderWeeklyPdf(input: WeeklyPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const periodLabel = `${fmtDate(input.periodStart)} a ${fmtDate(input.periodEnd)}`;
  doc.setTitle(`Time Inovação · Acompanhamento semanal · ${periodLabel}`);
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

  const { open, done } = splitProjects(input.projects);
  const blocks: Block[] = [];
  if (!input.projects.length) blocks.push({ kind: "empty", h: 80 });
  if (open.length) {
    blocks.push({ kind: "section", title: "EM ANDAMENTO", note: "entregas na semana · Testando vale metade", h: SECTION_H });
    open.forEach((p) => blocks.push({ kind: "row", project: p, h: ROW_H + ROW_GAP }));
  }
  if (done.length) {
    blocks.push({ kind: "section", title: "CONCLUÍDOS", note: "100% das tarefas prontas", h: SECTION_H + 6 });
    for (const line of chipLines(done, f)) {
      blocks.push({ kind: "chips", projects: line, h: CHIP_H + CHIP_GAP });
    }
  }

  const without = [...(input.withoutSprint ?? [])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (without.length) {
    const lines = wrap(`Sem sprint na semana: ${without.join(", ")}`, f.body, NOTE_SIZE, CONTENT_W);
    blocks.push({ kind: "note", lines, h: 14 + lines.length * NOTE_LH });
  }

  const hl = parseHighlights(input.highlights);
  if (hl.items.length) {
    blocks.push({ kind: "section", title: hl.title, note: "", h: SECTION_H + 10 });
    const textW = CONTENT_W - HL_TEXT_X - HL_PAD;
    for (const it of hl.items) {
      const lines = wrap(it.text, f.body, HL_SIZE, textW);
      const h = HL_PAD * 2 + (it.title ? HL_TITLE + 6 : 0) + lines.length * HL_LH - 4;
      blocks.push({ kind: "highlight", title: it.title, lines, h: h + ROW_GAP });
    }
  }

  const pages = layout(blocks);
  const g = input.generatedAt;
  const generated = `Gerado pelo SprintFlow em ${fmtDate(g)}/${local(g).y} às ${fmtDateTime(g).slice(-5)}`;
  const year = local(input.periodEnd).y;

  pages.forEach((list, i) => {
    const page = doc.addPage([W, H]);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.paper });
    let y: number;
    if (i === 0) {
      hero(page, f, logo, periodLabel, year, input.weekNumber ?? null);
      stats(page, f, input.projects);
      y = FIRST_BODY;
    } else {
      smallHero(page, f, logo, periodLabel);
      y = NEXT_BODY;
    }
    for (const b of list) {
      if (b.kind === "section") section(page, f, b.title, b.note, y + (b.h - SECTION_H));
      else if (b.kind === "row") row(page, f, b.project, y);
      else if (b.kind === "chips") chips(page, f, b.projects, y);
      else if (b.kind === "highlight") highlight(page, f, b.title, b.lines, y, b.h - ROW_GAP);
      else if (b.kind === "note") note(page, f, b.lines, y);
      else emptyState(page, f, y);
      y += b.h;
    }
    footer(page, f, generated, pages.length > 1 ? `${i + 1}/${pages.length}` : null);
  });

  return await doc.save();
}

// ------------------------------------------------------------
// Faixas (topo e rodapé)
// ------------------------------------------------------------

function rings(page: PDFPage, bandH: number, scale = 1) {
  // Anel azul saindo pelo canto superior direito, como na identidade da Hubvision
  const cx = W + 24 * scale;
  const cy = H + 10 * scale;
  page.drawCircle({ x: cx, y: cy, size: 120 * scale, borderColor: C.blue, borderWidth: 40 * scale });
  page.drawCircle({ x: cx, y: cy, size: 92 * scale, borderColor: C.blueLight, borderWidth: 2.5, borderOpacity: 0.35 });
  if (scale < 1) return;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      page.drawCircle({ x: W - 150 + c * 11, y: H - bandH + 70 + r * 11, size: 1.1, color: C.blueLight, opacity: 0.5 });
    }
  }
}

function brand(page: PDFPage, f: Fonts, logo: PDFImage, top: number, h: number) {
  const w = (logo.width / logo.height) * h;
  page.drawImage(logo, { x: M, y: H - top - h, width: w, height: h });
  spaced(page, "HUBVISION", M + w + 14, H - top - h / 2 - h * 0.14, f.light, h * 0.4, h * 0.16, C.white);
}

function hero(page: PDFPage, f: Fonts, logo: PDFImage, periodLabel: string, year: number, week: number | null) {
  page.drawRectangle({ x: 0, y: H - HERO_H, width: W, height: HERO_H, color: C.navy });
  rings(page, HERO_H);
  brand(page, f, logo, 40, 26);

  // Quem fala: Time Inovação
  const eyebrowY = H - 104;
  page.drawRectangle({ x: M, y: eyebrowY + 3, width: 22, height: 2.2, color: C.blue });
  spaced(page, "TIME INOVAÇÃO", M + 32, eyebrowY, f.bodyBold, 13, 2.2, C.blueLight);

  page.drawText("ACOMPANHAMENTO", { x: M, y: H - 154, size: 50, font: f.display, color: C.white });
  page.drawText("SEMANAL DOS PROJETOS", { x: M, y: H - 191, size: 36, font: f.display, color: C.white });

  const when = `${week ? `Semana ${week}  ·  ` : ""}${periodLabel} de ${year}`;
  page.drawText(when, { x: M, y: H - 219, size: 12.5, font: f.body, color: C.onNavyMuted });
}

function smallHero(page: PDFPage, f: Fonts, logo: PDFImage, periodLabel: string) {
  page.drawRectangle({ x: 0, y: H - SMALL_HERO_H, width: W, height: SMALL_HERO_H, color: C.navy });
  rings(page, SMALL_HERO_H, 0.55);
  brand(page, f, logo, 24, 18);
  const w = spaced(page, "TIME INOVAÇÃO", M, H - 70, f.bodyBold, 10, 1.6, C.blueLight);
  page.drawText(`·  Acompanhamento semanal  ·  ${periodLabel}  ·  continuação`, {
    x: M + w + 8,
    y: H - 70,
    size: 10,
    font: f.body,
    color: C.onNavyMuted,
  });
}

function footer(page: PDFPage, f: Fonts, generated: string, pageLabel: string | null) {
  page.drawRectangle({ x: 0, y: 0, width: W, height: FOOTER_H, color: C.navy });
  const y = FOOTER_H / 2 - 3;
  spaced(page, "TIME INOVAÇÃO  ·  HUBVISION", M, y, f.bodyBold, 8, 1.3, C.white);
  const right = pageLabel ? `${generated}   ·   ${pageLabel}` : generated;
  page.drawText(right, { x: W - M - f.body.widthOfTextAtSize(right, 8), y, size: 8, font: f.body, color: C.onNavyMuted });
}

// ------------------------------------------------------------
// Números da semana
// ------------------------------------------------------------

function stats(page: PDFPage, f: Fonts, projects: WeeklyPdfProject[]) {
  const gap = 12;
  const w = (CONTENT_W - gap * 2) / 3;
  const avg = projects.length ? Math.round(projects.reduce((s, p) => s + p.pct, 0) / projects.length) : 0;
  const deliveries = projects.reduce((s, p) => s + p.deliveries, 0);
  const cy = STATS_TOP + STATS_H / 2;

  const box = (i: number) => {
    const x = M + i * (w + gap);
    roundRect(page, x, STATS_TOP, w, STATS_H, 12, { color: C.white, borderColor: C.line, borderWidth: 0.7 });
    return x;
  };

  // 1. Progresso médio, com anel
  let x = box(0);
  const r = 24;
  const dcx = x + 18 + r;
  donut(page, dcx, cy, r, avg);
  const v = `${avg}%`;
  page.drawText(v, { x: dcx - f.display.widthOfTextAtSize(v, 15) / 2, y: H - cy - 5.2, size: 15, font: f.display, color: C.ink });
  label(page, f, ["PROGRESSO", "MÉDIO"], dcx + r + 14, cy);

  // 2. Projetos acompanhados
  x = box(1);
  bigNumber(page, f, String(projects.length), ["PROJETOS", "ACOMPANHADOS"], x, cy, C.ink);

  // 3. Entregas na semana (tarefas que chegaram em Concluído no período)
  x = box(2);
  bigNumber(page, f, String(deliveries), ["ENTREGAS", "NA SEMANA"], x, cy, deliveries > 0 ? C.blue : C.ink);
}

function bigNumber(page: PDFPage, f: Fonts, n: string, lines: string[], x: number, cy: number, color: RGB) {
  const size = 38;
  page.drawText(n, { x: x + 20, y: H - cy - size * 0.35, size, font: f.display, color });
  label(page, f, lines, x + 20 + f.display.widthOfTextAtSize(n, size) + 12, cy);
}

function label(page: PDFPage, f: Fonts, lines: string[], x: number, cy: number) {
  const lh = 12;
  const top = cy - ((lines.length - 1) * lh) / 2;
  lines.forEach((t, i) => spaced(page, t, x, H - (top + i * lh) - 3, f.bodyBold, 8.5, 1, C.inkMuted));
}

function donut(page: PDFPage, cx: number, cy: number, r: number, pct: number) {
  const stroke = 6;
  page.drawCircle({ x: cx, y: H - cy, size: r, borderColor: C.track, borderWidth: stroke });
  const p = Math.max(0, Math.min(100, pct));
  if (p <= 0) return;
  if (p >= 100) {
    page.drawCircle({ x: cx, y: H - cy, size: r, borderColor: C.blue, borderWidth: stroke });
    return;
  }
  // Arco no sentido horário a partir do topo (coordenadas do SVG: y para baixo, origem em cx-r, cy-r).
  const a = (p / 100) * Math.PI * 2;
  const ex = r + r * Math.sin(a);
  const ey = r - r * Math.cos(a);
  page.drawSvgPath(`M ${r} 0 A ${r} ${r} 0 ${p > 50 ? 1 : 0} 1 ${ex} ${ey}`, {
    x: cx - r,
    y: H - (cy - r),
    borderColor: C.blue,
    borderWidth: stroke,
    borderLineCap: LineCapStyle.Round,
  });
}

// ------------------------------------------------------------
// Lista de projetos
// ------------------------------------------------------------

function section(page: PDFPage, f: Fonts, title: string, note: string, top: number) {
  page.drawRectangle({ x: M, y: H - top - 18, width: 3.5, height: 15, color: C.blue });
  page.drawText(title, { x: M + 12, y: H - top - 17, size: 17, font: f.display, color: C.ink });
  page.drawText(note, { x: W - M - f.body.widthOfTextAtSize(note, 9), y: H - top - 15, size: 9, font: f.body, color: C.inkMuted });
}

function row(page: PDFPage, f: Fonts, p: WeeklyPdfProject, top: number) {
  roundRect(page, M, top, CONTENT_W, ROW_H, 10, { color: C.white, borderColor: C.line, borderWidth: 0.7 });
  const pad = 16;
  const pctCol = 52; // % alinhado à direita
  const right = pctCol + 10 + 84; // % + pílula das entregas
  const leftW = CONTENT_W - pad * 2 - right - 10;

  page.drawText(truncate(p.name, f.bodyBold, 12.5, leftW), { x: M + pad, y: H - top - 19.5, size: 12.5, font: f.bodyBold, color: C.ink });

  // Barra
  const barTop = top + 28;
  roundRect(page, M + pad, barTop, leftW, 7, 3.5, { color: C.track });
  const fill = (leftW * Math.max(0, Math.min(100, p.pct))) / 100;
  if (fill > 0) roundRect(page, M + pad, barTop, fill, 7, 3.5, { color: C.blue });

  // % à direita
  const rx = M + CONTENT_W - pad;
  const pctText = `${p.pct}%`;
  const ps = 26;
  page.drawText(pctText, {
    x: rx - f.display.widthOfTextAtSize(pctText, ps),
    y: H - top - ROW_H / 2 - ps * 0.34,
    size: ps,
    font: f.display,
    color: C.ink,
  });

  // Entregas na semana, em pílula (alinhada à esquerda da coluna do %)
  const up = p.deliveries > 0;
  const dText = up ? plural(p.deliveries, "entrega", "entregas") : "sem entregas";
  const ds = 9.5;
  const arrow = 0;
  const pillW = f.bodyBold.widthOfTextAtSize(dText, ds) + 16 + arrow;
  const pillH = 18;
  const px = rx - pctCol - 10 - pillW;
  const py = top + (ROW_H - pillH) / 2;
  roundRect(page, px, py, pillW, pillH, pillH / 2, { color: up ? C.blueSoft : C.track });
  page.drawText(dText, {
    x: px + 8 + arrow,
    y: H - py - pillH / 2 - ds * 0.34,
    size: ds,
    font: f.bodyBold,
    color: up ? C.blue : C.inkMuted,
  });
}

const chipText = (p: WeeklyPdfProject, f: Fonts) => truncate(p.name, f.bodyBold, 11, CONTENT_W - 60);
const chipWidth = (p: WeeklyPdfProject, f: Fonts) => f.bodyBold.widthOfTextAtSize(chipText(p, f), 11) + 42;

function chipLines(projects: WeeklyPdfProject[], f: Fonts) {
  const lines: WeeklyPdfProject[][] = [[]];
  let used = 0;
  for (const p of projects) {
    const w = chipWidth(p, f);
    if (used && used + w > CONTENT_W) {
      lines.push([]);
      used = 0;
    }
    lines[lines.length - 1].push(p);
    used += w + CHIP_GAP;
  }
  return lines;
}

function chips(page: PDFPage, f: Fonts, list: WeeklyPdfProject[], top: number) {
  let x = M;
  for (const p of list) {
    const w = chipWidth(p, f);
    roundRect(page, x, top, w, CHIP_H, CHIP_H / 2, { color: C.white, borderColor: C.line, borderWidth: 0.7 });
    // bolinha azul com check
    const cx = x + 15;
    const cy = top + CHIP_H / 2;
    page.drawCircle({ x: cx, y: H - cy, size: 7, color: C.blue });
    page.drawSvgPath("M 0 2.6 L 2.3 5 L 6.6 0.4", {
      x: cx - 3.3,
      y: H - (cy - 2.6),
      borderColor: C.white,
      borderWidth: 1.5,
      borderLineCap: LineCapStyle.Round,
    });
    page.drawText(chipText(p, f), { x: x + 28, y: H - cy - 3.8, size: 11, font: f.bodyBold, color: C.ink });
    x += w + CHIP_GAP;
  }
}

function highlight(page: PDFPage, f: Fonts, title: string, lines: string[], top: number, h: number) {
  roundRect(page, M, top, CONTENT_W, h, 10, { color: C.white, borderColor: C.line, borderWidth: 0.7 });
  const x = M + HL_TEXT_X;
  let y = top + HL_PAD;
  page.drawCircle({ x: M + 16, y: H - (y + 6), size: 3.6, color: C.blue });
  if (title) {
    page.drawText(truncate(title, f.bodyBold, HL_TITLE, CONTENT_W - HL_TEXT_X - HL_PAD), {
      x,
      y: H - y - HL_TITLE * 0.85,
      size: HL_TITLE,
      font: f.bodyBold,
      color: C.ink,
    });
    y += HL_TITLE + 6;
  }
  for (const l of lines) {
    page.drawText(l, { x, y: H - y - HL_SIZE * 0.85, size: HL_SIZE, font: f.body, color: C.inkMuted });
    y += HL_LH;
  }
}

function note(page: PDFPage, f: Fonts, lines: string[], top: number) {
  let y = top + 6;
  for (const l of lines) {
    page.drawText(l, { x: M, y: H - y - NOTE_SIZE * 0.85, size: NOTE_SIZE, font: f.body, color: C.inkMuted });
    y += NOTE_LH;
  }
}

function emptyState(page: PDFPage, f: Fonts, top: number) {
  roundRect(page, M, top, CONTENT_W, 64, 10, { color: C.white, borderColor: C.line, borderWidth: 0.7 });
  page.drawText("Nenhum projeto com sprint na semana.", {
    x: M + 18,
    y: H - top - 36,
    size: 13,
    font: f.body,
    color: C.inkMuted,
  });
}

// ------------------------------------------------------------
// Utilitários de desenho
// ------------------------------------------------------------

/** Retângulo arredondado; `top` é a distância do topo da página. */
function roundRect(
  page: PDFPage,
  x: number,
  top: number,
  w: number,
  h: number,
  r: number,
  opts: { color?: RGB; borderColor?: RGB; borderWidth?: number }
) {
  const rr = Math.min(r, w / 2, h / 2);
  const path =
    `M ${rr} 0 H ${w - rr} A ${rr} ${rr} 0 0 1 ${w} ${rr} V ${h - rr} A ${rr} ${rr} 0 0 1 ${w - rr} ${h} ` +
    `H ${rr} A ${rr} ${rr} 0 0 1 0 ${h - rr} V ${rr} A ${rr} ${rr} 0 0 1 ${rr} 0 Z`;
  page.drawSvgPath(path, { x, y: H - top, color: opts.color, borderColor: opts.borderColor, borderWidth: opts.borderWidth ?? 0 });
}

function spacedWidth(text: string, font: PDFFont, size: number, spacing: number) {
  return font.widthOfTextAtSize(text, size) + spacing * Math.max(0, [...text].length - 1);
}

/** Texto com espaçamento entre letras (o pdf-lib não tem isso pronto). Devolve a largura. */
function spaced(page: PDFPage, text: string, x: number, y: number, font: PDFFont, size: number, spacing: number, color: RGB) {
  let cx = x;
  for (const ch of text) {
    page.drawText(ch, { x: cx, y, size, font, color });
    cx += font.widthOfTextAtSize(ch, size) + spacing;
  }
  return cx - spacing - x;
}

/** Quebra o texto em linhas que cabem em `maxW`. */
function wrap(text: string, font: PDFFont, size: number, maxW: number) {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && font.widthOfTextAtSize(next, size) > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.map((l) => truncate(l, font, size, maxW));
}

function truncate(text: string, font: PDFFont, size: number, maxW: number) {
  if (font.widthOfTextAtSize(text, size) <= maxW) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
