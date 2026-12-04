import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/** Uma parte da transcrição da reunião de um planning, de um projeto da pauta (só Admin). */
export type Transcript = Tables<"planning_transcripts">;
export type TranscriptSource = "paste" | "file" | "audio";

export const TRANSCRIPT_SOURCE_LABEL: Record<string, string> = {
  paste: "Texto colado",
  file: "Arquivo",
  audio: "Gravação transcrita",
};

export const TRANSCRIPT_ACCEPT = ".txt,.vtt,.docx,text/plain,text/vtt,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_TRANSCRIPT_CHARS = 2_000_000;
export const MAX_TRANSCRIPT_FILE_BYTES = 20 * 1024 * 1024;

/** Todas as partes da transcrição do planning (de todos os projetos), da mais antiga para a mais nova. */
export async function fetchTranscripts(planningId: string) {
  const { data, error } = await supabase
    .from("planning_transcripts")
    .select("*")
    .eq("planning_id", planningId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Transcript[];
}

/** Acrescenta uma parte à transcrição de um projeto (null = Assuntos gerais). Não apaga as outras. */
export async function addTranscriptPart(
  planningId: string,
  projectId: string | null,
  input: { source: TranscriptSource; file_name: string | null; content: string }
) {
  const content = normalizeText(input.content);
  if (!content) throw new Error("A transcrição está vazia.");
  if (content.length > MAX_TRANSCRIPT_CHARS) throw new Error("Transcrição grande demais (mais de 2 milhões de letras).");
  const { error } = await supabase.from("planning_transcripts").insert({ planning_id: planningId, project_id: projectId, ...input, content });
  if (error) throw error;
}

export async function deleteTranscriptPart(id: string) {
  const { error } = await supabase.from("planning_transcripts").delete().eq("id", id);
  if (error) throw error;
}

// ------------------------------------------------------------
// Ler arquivos (sem biblioteca: .txt, .vtt e .docx)
// ------------------------------------------------------------

/** Quebras de linha iguais, sem espaços sobrando e no máximo uma linha em branco seguida. */
export function normalizeText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Legenda WebVTT → texto. Cada fala vira "[00:12:05] Fulano: texto"; falas seguidas da mesma
 * pessoa sem tempo novo continuam na mesma linha.
 */
export function vttToText(vtt: string) {
  const lines = vtt.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let stamp: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push(`${stamp ? `[${stamp}] ` : ""}${buf.join(" ")}`);
    buf = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /^WEBVTT/.test(line) || /^(NOTE|STYLE|REGION)\b/.test(line)) {
      flush();
      continue;
    }
    const time = line.match(/^(\d{1,2}:)?(\d{2}):(\d{2})[.,]\d{3}\s+-->/);
    if (time) {
      flush();
      const h = time[1] ? time[1].slice(0, -1).padStart(2, "0") : "00";
      stamp = `${h}:${time[2]}:${time[3]}`;
      continue;
    }
    if (/^\d+$/.test(line) && !buf.length) continue; // número do trecho
    // <v Fulano>texto</v> → "Fulano: texto"
    const voiced = line.replace(/<v(?:\.[^ >]*)?\s+([^>]+)>/g, "$1: ").replace(/<[^>]+>/g, "");
    buf.push(voiced.trim());
  }
  flush();
  return normalizeText(out.join("\n"));
}

/** Texto do document.xml de um .docx: cada parágrafo numa linha. */
export function docxXmlToText(xml: string) {
  const decode = (s: string) =>
    s
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&amp;/g, "&");
  const paragraphs = xml.split(/<\/w:p>/);
  const lines = paragraphs.map((p) => {
    const parts: string[] = [];
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(p))) {
      if (m[0] === "<w:tab/>") parts.push("\t");
      else if (m[0] === "<w:br/>") parts.push("\n");
      else parts.push(decode(m[1]));
    }
    return parts.join("");
  });
  return normalizeText(lines.join("\n"));
}

/** Lê um arquivo de dentro de um .zip (o .docx é um zip), sem biblioteca. */
export async function readZipEntry(buffer: ArrayBuffer, name: string): Promise<string | null> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  // Fim do diretório central: assinatura 0x06054b50, procurada de trás para frente.
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 66_000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) return null;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const entryName = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (entryName === name) {
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = bytes.subarray(start, start + compSize);
      if (method === 0) return dec.decode(data);
      if (method !== 8) return null;
      const stream = new Response(data).body!.pipeThrough(new DecompressionStream("deflate-raw"));
      return dec.decode(await new Response(stream).arrayBuffer());
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** Lê o arquivo escolhido (.txt, .vtt ou .docx) e devolve o texto. */
export async function readTranscriptFile(file: File) {
  if (file.size > MAX_TRANSCRIPT_FILE_BYTES) throw new Error("Arquivo grande demais (máximo 20 MB).");
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) {
    const xml = await readZipEntry(await file.arrayBuffer(), "word/document.xml");
    if (!xml) throw new Error("Não foi possível ler este .docx. Baixe a transcrição como .txt e tente de novo.");
    return docxXmlToText(xml);
  }
  const text = await file.text();
  if (name.endsWith(".vtt") || text.startsWith("WEBVTT")) return vttToText(text);
  if (name.endsWith(".txt") || file.type.startsWith("text/")) return normalizeText(text);
  throw new Error("Formato não aceito. Use .txt, .vtt ou .docx.");
}

// ------------------------------------------------------------
// Números e busca
// ------------------------------------------------------------

export function countWords(text: string) {
  return (text.match(/\S+/g) ?? []).length;
}

/** Último "[hh:mm:ss]" ou "hh:mm:ss" do texto: dá uma ideia da duração da reunião. */
export function lastTimestamp(text: string) {
  const all = text.match(/\b\d{1,2}:\d{2}:\d{2}\b/g);
  return all?.length ? all[all.length - 1] : null;
}

/** Quantas vezes a busca aparece (sem diferenciar maiúsculas e acentos). */
export function countMatches(text: string, query: string) {
  const q = fold(query.trim());
  if (q.length < 2) return 0;
  const t = fold(text);
  let n = 0;
  for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) n++;
  return n;
}

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
