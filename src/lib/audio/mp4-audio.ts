/**
 * Lê só o que precisa de um MP4/MOV/M4A para tirar o áudio, sem abrir o arquivo inteiro na
 * memória (o vídeo do Meet pode ter vários GB):
 *
 *   1. percorre as caixas do topo até achar a "moov" (pode estar no começo ou no fim);
 *   2. dentro dela, acha a faixa de som (hdlr = "soun") e a configuração AAC (esds);
 *   3. monta a lista de amostras de áudio (posição no arquivo, tamanho, tempo) a partir de
 *      stts / stsz / stsc / stco (ou co64).
 *
 * Depois o navegador lê só os pedaços de áudio, decodifica (AudioDecoder) e recomprime.
 */

export type ByteSource = {
  size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
};

export const fileSource = (file: Blob): ByteSource => ({
  size: file.size,
  read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
});

export type Mp4AudioTrack = {
  codec: string; // "mp4a.40.2"
  sampleRate: number;
  channels: number;
  description: Uint8Array; // AudioSpecificConfig
  timescale: number;
  durationSeconds: number;
  offsets: Float64Array;
  sizes: Uint32Array;
  times: Float64Array; // segundos
};

type Box = { type: string; start: number; size: number; header: number };

const typeOf = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** Caixas filhas dentro de um trecho já lido. */
function children(buf: Uint8Array, start: number, end: number): Box[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = v.getUint32(o);
    const type = typeOf(buf, o + 4);
    let header = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(o + 8));
      header = 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < header || o + size > end) break;
    out.push({ type, start: o, size, header });
    o += size;
  }
  return out;
}

const find = (buf: Uint8Array, start: number, end: number, type: string) => children(buf, start, end).find((b) => b.type === type);

/** Acha a caixa "moov" percorrendo o topo do arquivo. */
export async function findMoov(src: ByteSource) {
  let o = 0;
  while (o + 8 <= src.size) {
    const head = await src.read(o, 16);
    const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let size = v.getUint32(0);
    const type = typeOf(head, 4);
    if (size === 1) size = Number(v.getBigUint64(8));
    else if (size === 0) size = src.size - o;
    if (size < 8) return null;
    if (type === "moov") return { start: o, size };
    o += size;
  }
  return null;
}

/** Bytes de um descritor MPEG-4 (tamanho em até 4 bytes de 7 bits). */
function readDescriptor(b: Uint8Array, o: number) {
  const tag = b[o];
  let len = 0;
  let i = o + 1;
  for (let n = 0; n < 4; n++) {
    const x = b[i++];
    len = (len << 7) | (x & 0x7f);
    if (!(x & 0x80)) break;
  }
  return { tag, start: i, len };
}

/** AudioSpecificConfig de dentro da caixa esds. */
export function parseEsds(b: Uint8Array, start: number, end: number) {
  let o = start + 4; // versão e flags
  const es = readDescriptor(b, o);
  if (es.tag !== 0x03) return null;
  o = es.start + 3; // ES_ID (2) + flags (1)
  const flags = b[es.start + 2];
  if (flags & 0x80) o += 2;
  if (flags & 0x40) o += 1 + b[o];
  if (flags & 0x20) o += 2;
  const dc = readDescriptor(b, o);
  if (dc.tag !== 0x04) return null;
  const objectType = b[dc.start];
  o = dc.start + 13;
  while (o < Math.min(end, dc.start + dc.len)) {
    const d = readDescriptor(b, o);
    if (d.tag === 0x05) return { objectType, asc: b.slice(d.start, d.start + d.len) };
    o = d.start + d.len;
  }
  return null;
}

/** Lê a moov (já em memória) e devolve a primeira faixa de áudio AAC. */
export function parseMoov(moov: Uint8Array): Mp4AudioTrack | null {
  const v = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const root = children(moov, 8, moov.length);
  for (const trak of root.filter((b) => b.type === "trak")) {
    const mdia = find(moov, trak.start + trak.header, trak.start + trak.size, "mdia");
    if (!mdia) continue;
    const ms = mdia.start + mdia.header;
    const me = mdia.start + mdia.size;
    const hdlr = find(moov, ms, me, "hdlr");
    if (!hdlr || typeOf(moov, hdlr.start + hdlr.header + 8) !== "soun") continue;
    const mdhd = find(moov, ms, me, "mdhd");
    const minf = find(moov, ms, me, "minf");
    if (!mdhd || !minf) continue;
    const mv = mdhd.start + mdhd.header;
    const version = moov[mv];
    const timescale = version === 1 ? v.getUint32(mv + 20) : v.getUint32(mv + 12);
    const duration = version === 1 ? Number(v.getBigUint64(mv + 24)) : v.getUint32(mv + 16);
    const stbl = find(moov, minf.start + minf.header, minf.start + minf.size, "stbl");
    if (!stbl) continue;
    const ss = stbl.start + stbl.header;
    const se = stbl.start + stbl.size;
    const stsd = find(moov, ss, se, "stsd");
    if (!stsd) continue;
    // Primeira descrição de amostra: precisa ser mp4a (AAC).
    const entry = stsd.start + stsd.header + 8;
    if (typeOf(moov, entry + 4) !== "mp4a") throw new Error("O áudio deste arquivo não é AAC. Exporte como MP4 (AAC), MP3 ou WAV.");
    const entrySize = v.getUint32(entry);
    const channels = v.getUint16(entry + 8 + 16);
    const sampleRate = v.getUint32(entry + 8 + 24) >>> 16;
    // A esds pode estar depois de campos extras (MOV versões 1/2) ou dentro de "wave":
    // procura a etiqueta "esds" dentro da descrição.
    let esds: ReturnType<typeof parseEsds> = null;
    for (let i = entry + 8; i + 8 < entry + entrySize; i++) {
      if (typeOf(moov, i + 4) === "esds") {
        esds = parseEsds(moov, i + 8, i + v.getUint32(i));
        break;
      }
    }
    if (!esds) throw new Error("Não achei a configuração do áudio (esds) neste arquivo.");
    const aot = esds.asc.length ? esds.asc[0] >> 3 : 2;

    // Tabelas de amostras
    const stts = find(moov, ss, se, "stts");
    const stsz = find(moov, ss, se, "stsz");
    const stsc = find(moov, ss, se, "stsc");
    const stco = find(moov, ss, se, "stco") ?? find(moov, ss, se, "co64");
    if (!stts || !stsz || !stsc || !stco) throw new Error("Tabela de amostras de áudio incompleta.");

    const zb = stsz.start + stsz.header;
    const fixed = v.getUint32(zb + 4);
    const count = v.getUint32(zb + 8);
    const sizes = new Uint32Array(count);
    for (let i = 0; i < count; i++) sizes[i] = fixed || v.getUint32(zb + 12 + i * 4);

    const times = new Float64Array(count);
    const tb = stts.start + stts.header;
    let t = 0;
    let k = 0;
    for (let e = 0, n = v.getUint32(tb + 4); e < n && k < count; e++) {
      const c = v.getUint32(tb + 8 + e * 8);
      const delta = v.getUint32(tb + 12 + e * 8);
      for (let j = 0; j < c && k < count; j++, k++) {
        times[k] = t / timescale;
        t += delta;
      }
    }

    const cb = stco.start + stco.header;
    const chunkCount = v.getUint32(cb + 4);
    const is64 = stco.type === "co64";
    const chunkOffset = (i: number) => (is64 ? Number(v.getBigUint64(cb + 8 + i * 8)) : v.getUint32(cb + 8 + i * 4));

    const scb = stsc.start + stsc.header;
    const scn = v.getUint32(scb + 4);
    const offsets = new Float64Array(count);
    let sample = 0;
    for (let e = 0; e < scn; e++) {
      const first = v.getUint32(scb + 8 + e * 12) - 1;
      const per = v.getUint32(scb + 12 + e * 12);
      const last = e + 1 < scn ? v.getUint32(scb + 8 + (e + 1) * 12) - 1 : chunkCount;
      for (let ch = first; ch < last && sample < count; ch++) {
        let off = chunkOffset(ch);
        for (let j = 0; j < per && sample < count; j++) {
          offsets[sample] = off;
          off += sizes[sample];
          sample++;
        }
      }
    }

    return {
      codec: `mp4a.40.${aot || 2}`,
      sampleRate,
      channels: channels || 2,
      description: esds.asc,
      timescale,
      durationSeconds: timescale ? duration / timescale : 0,
      offsets,
      sizes,
      times,
    };
  }
  return null;
}

/** Abre o arquivo e devolve a faixa de áudio (ou um erro explicando). */
export async function readMp4AudioTrack(src: ByteSource) {
  const moov = await findMoov(src);
  if (!moov) throw new Error("Não achei o índice do vídeo (moov). O arquivo pode estar incompleto.");
  if (moov.size > 200 * 1024 * 1024) throw new Error("Índice do vídeo grande demais.");
  const track = parseMoov(await src.read(moov.start, moov.size));
  if (!track) throw new Error("Este arquivo não tem áudio.");
  return track;
}
