/**
 * Ferramentas de áudio sem navegador (testáveis): juntar canais, mudar a taxa de amostragem
 * e ler WAV.
 */

/** Média dos canais (estéreo → mono). */
export function mixToMono(channels: Float32Array[]) {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  const k = 1 / channels.length;
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}

/**
 * Muda a taxa de amostragem em fluxo (pedaço por pedaço, sem emendas). Para baixar
 * (48 kHz → 16 kHz) tira a média de cada janela, o que já corta os agudos; para subir,
 * interpola.
 */
export class StreamResampler {
  private pending = new Float32Array(0);
  private pos = 0;
  private readonly ratio: number;

  constructor(readonly inRate: number, readonly outRate: number) {
    this.ratio = inRate / outRate;
  }

  push(input: Float32Array): Float32Array {
    if (this.inRate === this.outRate) return input;
    const buf = new Float32Array(this.pending.length + input.length);
    buf.set(this.pending, 0);
    buf.set(input, this.pending.length);
    const r = this.ratio;
    const out: number[] = [];
    let pos = this.pos;
    if (r >= 1) {
      while (pos + r <= buf.length) {
        const a = Math.floor(pos);
        const b = Math.max(a + 1, Math.floor(pos + r));
        let sum = 0;
        for (let i = a; i < b; i++) sum += buf[i];
        out.push(sum / (b - a));
        pos += r;
      }
    } else {
      while (pos + 1 < buf.length) {
        const a = Math.floor(pos);
        const f = pos - a;
        out.push(buf[a] * (1 - f) + buf[a + 1] * f);
        pos += r;
      }
    }
    const drop = Math.floor(pos);
    this.pending = buf.slice(drop);
    this.pos = pos - drop;
    return Float32Array.from(out);
  }
}

export type WavInfo = {
  format: number; // 1 = PCM inteiro, 3 = float
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataStart: number;
  dataSize: number;
};

/** Lê o cabeçalho de um WAV (RIFF). */
export function parseWavHeader(head: Uint8Array, fileSize: number): WavInfo {
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const tag = (o: number) => String.fromCharCode(head[o], head[o + 1], head[o + 2], head[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Este arquivo não é um WAV válido.");
  let o = 12;
  let fmt: Omit<WavInfo, "dataStart" | "dataSize"> | null = null;
  while (o + 8 <= head.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      let format = v.getUint16(o + 8, true);
      if (format === 0xfffe && size >= 26) format = v.getUint16(o + 32, true); // WAVE_FORMAT_EXTENSIBLE
      fmt = {
        format,
        channels: v.getUint16(o + 10, true),
        sampleRate: v.getUint32(o + 12, true),
        bitsPerSample: v.getUint16(o + 22, true),
      };
    } else if (id === "data") {
      if (!fmt) break;
      if (fmt.format !== 1 && fmt.format !== 3) throw new Error("WAV comprimido não é aceito. Use WAV PCM, MP3 ou M4A.");
      const dataStart = o + 8;
      const dataSize = Math.min(size || fileSize - dataStart, fileSize - dataStart);
      return { ...fmt, dataStart, dataSize };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error("Não achei o áudio dentro deste WAV.");
}

/** Bytes de WAV → canais em float (-1 a 1). */
export function decodeWavFrames(bytes: Uint8Array, info: WavInfo): Float32Array[] {
  const bps = info.bitsPerSample / 8;
  const frame = bps * info.channels;
  const n = Math.floor(bytes.length / frame);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chans = Array.from({ length: info.channels }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < info.channels; c++) {
      const o = i * frame + c * bps;
      let s: number;
      if (info.format === 3) s = bps === 8 ? v.getFloat64(o, true) : v.getFloat32(o, true);
      else if (bps === 1) s = (bytes[o] - 128) / 128;
      else if (bps === 2) s = v.getInt16(o, true) / 32768;
      else if (bps === 3) s = ((bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16)) << 8 >> 8) / 8388608;
      else s = v.getInt32(o, true) / 2147483648;
      chans[c][i] = s;
    }
  }
  return chans;
}

/** Procura o início de um quadro MP3 (11 bits de sincronia) a partir de uma posição. */
export function findMp3Sync(bytes: Uint8Array, from: number) {
  for (let i = Math.max(0, from); i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0 && (bytes[i + 1] & 0x06) !== 0) return i;
  }
  return -1;
}
