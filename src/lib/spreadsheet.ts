import { fold, readZipEntry } from "@/lib/transcript";

// ------------------------------------------------------------
// Planilha (.xlsx ou .csv) → texto para a IA do planning. Sem biblioteca.
// ------------------------------------------------------------

export const SPREADSHEET_ACCEPT = ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const MAX_SHEET_ROWS = 2000;
export const MAX_SHEET_CHARS = 200_000;
export const MAX_SHEET_FILE_BYTES = 20 * 1024 * 1024;

export type SheetField = "pessoa" | "projeto" | "atividade" | "tempo" | "prioridade" | "tipo" | "detalhes";

export const SHEET_FIELD_LABEL: Record<SheetField, string> = {
  pessoa: "Pessoa",
  projeto: "Projeto",
  atividade: "Atividade",
  tempo: "Tempo",
  prioridade: "Prioridade",
  tipo: "Tipo",
  detalhes: "Detalhes",
};

export type SheetData = {
  fileName: string;
  sheetName: string | null;
  /** Primeira linha com conteúdo. */
  headers: string[];
  /** Linhas de dados (sem a do cabeçalho), no máximo MAX_SHEET_ROWS. */
  rows: string[][];
  /** Quantas linhas de dados a planilha tem de verdade. */
  totalRows: number;
  truncated: boolean;
  /** Índice da coluna de cada campo conhecido (ausente = não achou). */
  columns: Partial<Record<SheetField, number>>;
  timeUnit: "horas" | "minutos";
};

// ------------------------------------------------------------
// Limpeza e colunas
// ------------------------------------------------------------

/** Tira linhas e colunas totalmente vazias e espaços das pontas. */
export function cleanGrid(grid: string[][]) {
  const rows = grid.map((r) => r.map((c) => (c ?? "").replace(/\u00a0/g, " ").trim())).filter((r) => r.some((c) => c !== ""));
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const keep: number[] = [];
  for (let c = 0; c < width; c++) if (rows.some((r) => (r[c] ?? "") !== "")) keep.push(c);
  return rows.map((r) => keep.map((c) => r[c] ?? ""));
}

// Ordem importa: "Tipo de atividade" é Tipo, "Horas da tarefa" é Tempo.
const FIELD_PATTERNS: [SheetField, RegExp][] = [
  ["tempo", /\b(horas?|hrs?|hs|tempo|estimativa|estimado|estimada|minutos?|min)\b/],
  ["prioridade", /\bprioridade\b|\bprio\b/],
  ["tipo", /\btipo\b|\bcategoria\b/],
  ["detalhes", /\b(detalhes?|observacao|observacoes|obs|comentarios?|notas?)\b/],
  ["projeto", /\b(projeto|projetos|cliente|sistema)\b/],
  ["atividade", /\b(atividade|atividades|tarefa|tarefas|demanda|demandas|descricao|titulo|o que)\b/],
  ["pessoa", /\b(pessoa|responsavel|dev|desenvolvedor|quem|nome|colaborador)\b/],
];

/** Acha a coluna de cada campo pelo nome do cabeçalho (sem acento nem maiúsculas). */
export function detectColumns(headers: string[]) {
  const columns: Partial<Record<SheetField, number>> = {};
  const used = new Set<number>();
  const folded = headers.map((h) => fold(h).replace(/[^a-z0-9]+/g, " ").trim());
  for (const [field, re] of FIELD_PATTERNS) {
    const idx = folded.findIndex((h, i) => !used.has(i) && h !== "" && re.test(h));
    if (idx >= 0) {
      columns[field] = idx;
      used.add(idx);
    }
  }
  const timeHeader = columns.tempo !== undefined ? folded[columns.tempo] : "";
  const timeUnit: "horas" | "minutos" = /\bmin(utos?)?\b/.test(timeHeader) ? "minutos" : "horas";
  return { columns, timeUnit };
}

/** Monta os dados a partir da grade lida: limpa, acha o cabeçalho e as colunas, limita as linhas. */
export function analyzeGrid(grid: string[][], fileName: string, sheetName: string | null = null): SheetData {
  const clean = cleanGrid(grid);
  if (clean.length < 2) throw new Error("A planilha não tem linhas com atividades.");
  const [headers, ...data] = clean;
  const { columns, timeUnit } = detectColumns(headers);
  return {
    fileName,
    sheetName,
    headers,
    rows: data.slice(0, MAX_SHEET_ROWS),
    totalRows: data.length,
    truncated: data.length > MAX_SHEET_ROWS,
    columns,
    timeUnit,
  };
}

/** Valores diferentes do projeto da pauta na coluna Projeto (para avisar que a planilha é de vários). */
export function otherProjects(sheet: SheetData, projectName: string) {
  const col = sheet.columns.projeto;
  if (col === undefined) return [];
  const mine = fold(projectName).trim();
  const found = new Set<string>();
  for (const r of sheet.rows) {
    const v = (r[col] ?? "").trim();
    if (v && fold(v).trim() !== mine) found.add(v);
  }
  return [...found];
}

// ------------------------------------------------------------
// Texto para a IA
// ------------------------------------------------------------

const BARE_NUMBER = /^-?\d+(?:[.,]\d+)?$/;

function timeValue(v: string, unit: "horas" | "minutos") {
  if (!BARE_NUMBER.test(v)) return v;
  return unit === "minutos" ? `${v} min` : `${v}h`;
}

/** Texto compacto: uma linha por atividade. Começa com "PLANILHA:" para a IA saber que não é conversa. */
export function sheetToText(sheet: SheetData) {
  const out: string[] = [];
  out.push(`PLANILHA: ${sheet.fileName}${sheet.sheetName ? ` (aba ${sheet.sheetName})` : ""} — cada linha é uma atividade`);
  const named = sheet.headers.map((h, i) => {
    const field = (Object.keys(sheet.columns) as SheetField[]).find((f) => sheet.columns[f] === i);
    return field ? (field === "tempo" ? `${SHEET_FIELD_LABEL[field]} (em ${sheet.timeUnit})` : SHEET_FIELD_LABEL[field]) : h || `Coluna ${i + 1}`;
  });
  out.push(`Colunas: ${named.join(" | ")}`);
  let size = out.join("\n").length;
  let cut = false;
  for (let n = 0; n < sheet.rows.length; n++) {
    const row = sheet.rows[n];
    const cells: string[] = [];
    row.forEach((v, i) => {
      if (!v) return;
      const field = (Object.keys(sheet.columns) as SheetField[]).find((f) => sheet.columns[f] === i);
      const label = field ? SHEET_FIELD_LABEL[field] : sheet.headers[i] || `Coluna ${i + 1}`;
      cells.push(`${label}: ${field === "tempo" ? timeValue(v, sheet.timeUnit) : v.replace(/\s*\n\s*/g, " ")}`);
    });
    if (!cells.length) continue;
    const line = `[Linha ${n + 1}] ${cells.join(" | ")}`;
    if (size + line.length + 1 > MAX_SHEET_CHARS) {
      cut = true;
      break;
    }
    out.push(line);
    size += line.length + 1;
  }
  if (cut) out.push("(planilha cortada: o resto das linhas não foi lido)");
  return out.join("\n");
}

// ------------------------------------------------------------
// CSV
// ------------------------------------------------------------

/** Decodifica em UTF-8; se aparecer caractere inválido, tenta windows-1252 (Excel brasileiro). */
export function decodeCsvBytes(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Separador mais usado na primeira linha com conteúdo (fora das aspas): ; , ou tab. */
export function detectDelimiter(text: string) {
  const counts: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (Object.values(counts).some((n) => n > 0)) break;
    } else if (!quoted && ch in counts) counts[ch]++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ",";
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// ------------------------------------------------------------
// XLSX (zip + XML)
// ------------------------------------------------------------

function xml(text: string) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML inválido.");
  return doc;
}

const all = (el: Document | Element, name: string) => Array.from(el.getElementsByTagNameNS("*", name));

/** Textos de xl/sharedStrings.xml (junta os pedaços de texto formatado; ignora a pronúncia <rPh>). */
export function parseSharedStrings(text: string) {
  return all(xml(text), "si").map((si) =>
    all(si, "t")
      .filter((t) => !t.parentElement || t.parentElement.localName !== "rPh")
      .map((t) => t.textContent ?? "")
      .join("")
  );
}

export type SheetRef = { name: string; target: string; hidden: boolean };

/** Abas do xl/workbook.xml com o arquivo de cada uma (pelo xl/_rels/workbook.xml.rels). */
export function parseWorkbook(workbookXml: string, relsXml: string): SheetRef[] {
  const rels = new Map<string, string>();
  for (const r of all(xml(relsXml), "Relationship")) {
    const id = r.getAttribute("Id");
    const target = r.getAttribute("Target");
    if (id && target) rels.set(id, target);
  }
  return all(xml(workbookXml), "sheet").flatMap((s) => {
    const rid = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? s.getAttribute("r:id");
    const target = rid ? rels.get(rid) : undefined;
    if (!target) return [];
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const state = s.getAttribute("state");
    return [{ name: s.getAttribute("name") ?? "", target: path, hidden: state === "hidden" || state === "veryHidden" }];
  });
}

/** "B3" → coluna 1 (começa em 0). */
export function columnIndex(ref: string) {
  const letters = (ref.match(/^[A-Za-z]+/) ?? [""])[0].toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

function numberText(raw: string) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  // 0.30000000000000004 → 0,3 ; datas ficam como o número cru do Excel.
  return String(Math.round(n * 10_000) / 10_000).replace(".", ",");
}

/** Grade de células de um xl/worksheets/sheetN.xml (buracos viram texto vazio). */
export function parseSheetXml(text: string, shared: string[]): string[][] {
  const grid: string[][] = [];
  let nextRow = 0;
  for (const rowEl of all(xml(text), "row")) {
    const rAttr = Number(rowEl.getAttribute("r"));
    const r = Number.isFinite(rAttr) && rAttr > 0 ? rAttr - 1 : nextRow;
    nextRow = r + 1;
    if (r > 100_000) break;
    let nextCol = 0;
    const cells: string[] = [];
    for (const c of Array.from(rowEl.children).filter((e) => e.localName === "c")) {
      const ref = c.getAttribute("r");
      const col = ref ? columnIndex(ref) : nextCol;
      nextCol = col + 1;
      const type = c.getAttribute("t");
      const v = all(c, "v")[0]?.textContent ?? "";
      let value = "";
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = all(c, "t").map((t) => t.textContent ?? "").join("");
      else if (type === "b") value = v === "1" ? "Sim" : v === "0" ? "Não" : v;
      else if (type === "str" || type === "e") value = v;
      else value = v === "" ? "" : numberText(v);
      while (cells.length < col) cells.push("");
      cells[col] = value;
    }
    while (grid.length < r) grid.push([]);
    grid[r] = cells;
  }
  return grid;
}

async function readXlsx(file: File): Promise<{ grid: string[][]; sheetName: string }> {
  const buffer = await file.arrayBuffer();
  const bad = () => new Error("Não foi possível ler esta planilha. Salve de novo como .xlsx ou .csv e tente de novo.");
  const workbook = await readZipEntry(buffer, "xl/workbook.xml");
  const rels = await readZipEntry(buffer, "xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw bad();
  const sharedXml = await readZipEntry(buffer, "xl/sharedStrings.xml");
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];
  // Primeira aba visível que tenha conteúdo.
  for (const sheet of parseWorkbook(workbook, rels).filter((s) => !s.hidden)) {
    const sheetXml = await readZipEntry(buffer, sheet.target);
    if (!sheetXml) continue;
    const grid = parseSheetXml(sheetXml, shared);
    if (cleanGrid(grid).length) return { grid, sheetName: sheet.name };
  }
  throw new Error("A planilha está vazia.");
}

/** Lê o arquivo escolhido (.xlsx ou .csv) e devolve as colunas e linhas já limpas. */
export async function readSpreadsheetFile(file: File): Promise<SheetData> {
  if (file.size > MAX_SHEET_FILE_BYTES) throw new Error("Arquivo grande demais (máximo 20 MB).");
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) throw new Error("Esse formato antigo (.xls) não é aceito. Abra no Excel e salve como .xlsx.");
  if (name.endsWith(".xlsx")) {
    const { grid, sheetName } = await readXlsx(file);
    return analyzeGrid(grid, file.name, sheetName);
  }
  if (name.endsWith(".csv")) {
    const text = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
    return analyzeGrid(parseCsv(text), file.name);
  }
  throw new Error("Formato não aceito. Use .xlsx ou .csv.");
}
