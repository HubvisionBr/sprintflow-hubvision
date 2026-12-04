import { describe, expect, it } from "vitest";
import { countMatches, countWords, docxXmlToText, lastTimestamp, normalizeText, readZipEntry, vttToText } from "@/lib/transcript";

/** Monta um .zip mínimo com um arquivo (guardado ou comprimido), como um .docx. */
async function makeZip(name: string, content: string, deflate: boolean) {
  const enc = new TextEncoder();
  const raw = enc.encode(content);
  const data = deflate
    ? new Uint8Array(await new Response(new Response(raw).body!.pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer())
    : raw;
  const fname = enc.encode(name);
  const local = new Uint8Array(30 + fname.length + data.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(8, deflate ? 8 : 0, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, raw.length, true);
  lv.setUint16(26, fname.length, true);
  local.set(fname, 30);
  local.set(data, 30 + fname.length);
  const central = new Uint8Array(46 + fname.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(10, deflate ? 8 : 0, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, raw.length, true);
  cv.setUint16(28, fname.length, true);
  cv.setUint32(42, 0, true);
  central.set(fname, 46);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, local.length, true);
  const all = new Uint8Array(local.length + central.length + end.length);
  all.set(local, 0);
  all.set(central, local.length);
  all.set(end, local.length + central.length);
  return all.buffer;
}

describe("leitura da transcrição", () => {
  it("limpa espaços e linhas em branco demais", () => {
    expect(normalizeText("  a  \r\n\r\n\r\n\r\nb c ")).toBe("a\n\nb c");
  });

  it("legenda .vtt vira texto com horário e nome", () => {
    const vtt = `WEBVTT

1
00:00:05.120 --> 00:00:09.000
<v Jean Ricardo>Bom dia, pessoal.</v>

2
01:42:10.000 --> 01:42:15.000
<v Ana>Essa semana eu fico com o login.</v>`;
    expect(vttToText(vtt)).toBe("[00:00:05] Jean Ricardo: Bom dia, pessoal.\n[01:42:10] Ana: Essa semana eu fico com o login.");
  });

  it("parágrafos do .docx viram linhas", () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>00:01:00 Jean:</w:t></w:r><w:r><w:t xml:space="preserve"> vamos l&amp;á</w:t></w:r></w:p>' +
      "<w:p><w:r><w:t>Segunda linha</w:t></w:r></w:p></w:body></w:document>";
    expect(docxXmlToText(xml)).toBe("00:01:00 Jean: vamos l&á\nSegunda linha");
  });

  it("lê o document.xml de dentro do zip (guardado e comprimido)", async () => {
    for (const deflate of [false, true]) {
      const zip = await makeZip("word/document.xml", "<w:p><w:t>Olá, reunião</w:t></w:p>", deflate);
      expect(await readZipEntry(zip, "word/document.xml")).toBe("<w:p><w:t>Olá, reunião</w:t></w:p>");
      expect(await readZipEntry(zip, "outro.xml")).toBeNull();
    }
  });

  it("contagens e busca sem acento", () => {
    const text = "[00:00:05] Reunião começou\n[03:58:12] Fim da reuniao";
    expect(countWords(text)).toBe(7);
    expect(lastTimestamp(text)).toBe("03:58:12");
    expect(countMatches(text, "REUNIÃO")).toBe(2);
    expect(countMatches(text, "x")).toBe(0);
  });
});
