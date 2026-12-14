import { describe, expect, it } from "vitest";
import {
  analyzeGrid,
  cleanGrid,
  columnIndex,
  decodeCsvBytes,
  detectColumns,
  detectDelimiter,
  otherProjects,
  parseCsv,
  parseSharedStrings,
  parseSheetXml,
  parseWorkbook,
  sheetToText,
} from "@/lib/spreadsheet";

describe("csv", () => {
  it("detecta o separador e lê aspas", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a,b,c")).toBe(",");
    expect(detectDelimiter("a\tb\tc")).toBe("\t");
    expect(detectDelimiter('"a;b;c",d')).toBe(",");
    const rows = parseCsv('Pessoa;Atividade\r\nAna;"Ajustar; a tela ""nova"""\r\nBia;Revisar\r\n');
    expect(rows).toEqual([["Pessoa", "Atividade"], ["Ana", 'Ajustar; a tela "nova"'], ["Bia", "Revisar"]]);
  });
  it("tira BOM e cai para windows-1252", () => {
    expect(decodeCsvBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe("A");
    expect(decodeCsvBytes(new Uint8Array([0x41, 0xe7, 0xe3, 0x6f]))).toBe("Ação");
  });
});

describe("colunas", () => {
  it("acha pelos nomes, sem acento nem maiúsculas", () => {
    const { columns, timeUnit } = detectColumns(["Responsável", "Cliente", "Descrição", "Horas", "Prioridade", "Tipo", "Observação"]);
    expect(columns).toEqual({ pessoa: 0, projeto: 1, atividade: 2, tempo: 3, prioridade: 4, tipo: 5, detalhes: 6 });
    expect(timeUnit).toBe("horas");
    expect(detectColumns(["Quem", "Tarefa", "Tempo (min)"])).toMatchObject({ columns: { pessoa: 0, atividade: 1, tempo: 2 }, timeUnit: "minutos" });
  });
  it("tira linhas e colunas vazias", () => {
    expect(cleanGrid([["", ""], [" a ", "", "b"], ["", "", ""], ["c", "", ""]])).toEqual([["a", "b"], ["c", ""]]);
  });
});

describe("texto para a IA", () => {
  const sheet = analyzeGrid(
    parseCsv("Pessoa;Projeto;Atividade;Horas;Sprint\nAna;Portal;Ajustar login;2,5;12\nBia;ERP;Revisar nota;1h30;13\n"),
    "semana.csv"
  );
  it("começa com a marca e uma linha por atividade", () => {
    const lines = sheetToText(sheet).split("\n");
    expect(lines[0]).toBe("PLANILHA: semana.csv — cada linha é uma atividade");
    expect(lines[2]).toBe("[Linha 1] Pessoa: Ana | Projeto: Portal | Atividade: Ajustar login | Tempo: 2,5h | Sprint: 12");
    expect(lines[3]).toContain("Tempo: 1h30");
  });
  it("limita as linhas e avisa", () => {
    const grid = [["Atividade"], ...Array.from({ length: 2500 }, (_, i) => [`T${i}`])];
    const big = analyzeGrid(grid, "g.csv");
    expect(big.rows).toHaveLength(2000);
    expect(big.truncated).toBe(true);
    expect(big.totalRows).toBe(2500);
  });
  it("avisa de projetos diferentes", () => {
    expect(otherProjects(sheet, "Portal")).toEqual(["ERP"]);
  });
  it("recusa planilha sem linhas", () => {
    expect(() => analyzeGrid([["Atividade"]], "v.csv")).toThrow();
  });
});

describe("xlsx (XML)", () => {
  it("lê textos compartilhados com formatação", () => {
    const xml = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Pessoa</t></si><si><r><t>Ajus</t></r><r><t xml:space="preserve">tar login</t></r></si></sst>`;
    expect(parseSharedStrings(xml)).toEqual(["Pessoa", "Ajustar login"]);
  });
  it("lê as abas e seus arquivos", () => {
    const wb = `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Oculta" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Semana" sheetId="2" r:id="rId2"/></sheets></workbook>`;
    const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`;
    expect(parseWorkbook(wb, rels)).toEqual([
      { name: "Oculta", target: "xl/worksheets/sheet1.xml", hidden: true },
      { name: "Semana", target: "xl/worksheets/sheet2.xml", hidden: false },
    ]);
  });
  it("lê as células, com buracos e tipos", () => {
    const sheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Horas</t></is></c></row>
      <row r="3"><c r="B3" t="str"><v>x</v></c><c r="C3"><v>2.5</v></c><c r="D3" t="b"><v>1</v></c><c r="E3"/></row>
    </sheetData></worksheet>`;
    expect(parseSheetXml(sheet, ["Pessoa"])).toEqual([["Pessoa", "", "Horas"], [], ["", "x", "2,5", "Sim", ""]]);
    expect(columnIndex("AA10")).toBe(26);
  });
});
