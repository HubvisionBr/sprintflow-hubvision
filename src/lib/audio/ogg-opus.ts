/**
 * Monta um arquivo Ogg Opus (o formato que a OpenAI e o Google aceitam) a partir dos
 * pacotes que o AudioEncoder do navegador devolve. Sem biblioteca.
 *
 * Página Ogg: "OggS", versão, tipo, posição (amostras a 48 kHz), série, número da página,
 * CRC, tabela de segmentos e os dados. CRC-32 do Ogg: polinômio 0x04C11DB7, início 0.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

export function oggCrc(data: Uint8Array) {
  let crc = 0;
  for (let i = 0; i < data.length; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ data[i]) & 0xff]) >>> 0;
  return crc >>> 0;
}

/** Tamanhos dos segmentos de um pacote (lacing): 255, 255, …, resto. */
export function lacing(length: number) {
  const out: number[] = [];
  let n = length;
  while (n >= 255) {
    out.push(255);
    n -= 255;
  }
  out.push(n);
  return out;
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

export function opusHead(channels: number, preSkip: number, inputRate: number) {
  const b = new Uint8Array(19);
  b.set(ascii("OpusHead"), 0);
  const v = new DataView(b.buffer);
  b[8] = 1; // versão
  b[9] = channels;
  v.setUint16(10, preSkip, true);
  v.setUint32(12, inputRate, true);
  v.setInt16(16, 0, true); // ganho
  b[18] = 0; // mapeamento de canais
  return b;
}

export function opusTags(vendor = "SprintFlow") {
  const vb = ascii(vendor);
  const b = new Uint8Array(8 + 4 + vb.length + 4);
  b.set(ascii("OpusTags"), 0);
  const v = new DataView(b.buffer);
  v.setUint32(8, vb.length, true);
  b.set(vb, 12);
  v.setUint32(12 + vb.length, 0, true);
  return b;
}

const FLAG_BOS = 0x02;
const FLAG_EOS = 0x04;

export function oggPage(packets: Uint8Array[], granule: bigint, serial: number, seq: number, flags: number) {
  const segs = packets.flatMap((p) => lacing(p.length));
  if (segs.length > 255) throw new Error("Página Ogg com segmentos demais.");
  const body = packets.reduce((s, p) => s + p.length, 0);
  const page = new Uint8Array(27 + segs.length + body);
  const v = new DataView(page.buffer);
  page.set(ascii("OggS"), 0);
  page[4] = 0;
  page[5] = flags;
  v.setBigInt64(6, granule, true);
  v.setUint32(14, serial, true);
  v.setUint32(18, seq, true);
  v.setUint32(22, 0, true);
  page[26] = segs.length;
  page.set(segs, 27);
  let o = 27 + segs.length;
  for (const p of packets) {
    page.set(p, o);
    o += p.length;
  }
  v.setUint32(22, oggCrc(page), true);
  return page;
}

/** Junta os pacotes Opus em páginas (~1 s cada) e devolve o arquivo .ogg. */
export class OggOpusWriter {
  private parts: Uint8Array[] = [];
  private pending: Uint8Array[] = [];
  private pendingSegs = 0;
  private seq = 0;
  private granule: bigint;
  private readonly serial: number;
  readonly preSkip: number;

  constructor(opts: { channels: number; inputRate: number; preSkip?: number; serial?: number }) {
    this.preSkip = opts.preSkip ?? 312;
    this.serial = opts.serial ?? (Math.random() * 0xffffffff) >>> 0;
    this.granule = BigInt(this.preSkip);
    this.parts.push(oggPage([opusHead(opts.channels, this.preSkip, opts.inputRate)], 0n, this.serial, this.seq++, FLAG_BOS));
    this.parts.push(oggPage([opusTags()], 0n, this.serial, this.seq++, 0));
  }

  /** Um pacote Opus e quanto tempo ele dura (microssegundos). */
  addPacket(data: Uint8Array, durationUs: number) {
    const segs = lacing(data.length).length;
    if (this.pendingSegs + segs > 255 || this.pending.length >= 50) this.flushPage(0);
    this.pending.push(data);
    this.pendingSegs += segs;
    this.granule += BigInt(Math.round((durationUs * 48000) / 1_000_000));
  }

  private flushPage(flags: number) {
    if (!this.pending.length && !(flags & FLAG_EOS)) return;
    this.parts.push(oggPage(this.pending, this.granule, this.serial, this.seq++, flags));
    this.pending = [];
    this.pendingSegs = 0;
  }

  /** Fecha o arquivo (última página com a marca de fim) e devolve os bytes. */
  finishBytes() {
    this.flushPage(FLAG_EOS);
    const out = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  /** Fecha o arquivo e devolve pronto para subir. */
  finish() {
    return new Blob([this.finishBytes()], { type: "audio/ogg" });
  }

  /** Quantos bytes já tem (aproximado, sem a página em aberto). */
  get size() {
    return this.parts.reduce((s, p) => s + p.length, 0);
  }
}
