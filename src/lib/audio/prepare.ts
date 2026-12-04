import { OggOpusWriter } from "@/lib/audio/ogg-opus";
import { fileSource, readMp4AudioTrack } from "@/lib/audio/mp4-audio";
import { StreamResampler, decodeWavFrames, findMp3Sync, mixToMono, parseWavHeader } from "@/lib/audio/pcm";

/**
 * Prepara a gravação da reunião NO NAVEGADOR, sem subir o vídeo:
 *   lê só o áudio (MP4/MOV/M4A, MP3 ou WAV) → junta os canais → 16 kHz → comprime em Opus
 *   (24 kbit/s, ~0,9 MB a cada 5 min) → corta em pedaços de 5 minutos (Ogg).
 * Cada pedaço pronto é entregue a onChunk (que sobe para o Storage) antes de seguir, então
 * a memória fica baixa mesmo com 4 horas de vídeo.
 */

export const TARGET_RATE = 16_000;
// 5 minutos: cada pedaço é transcrito rápido (a função do servidor tem ~150 s) e o horário
// de cada trecho fica com no máximo 5 minutos de diferença.
export const CHUNK_SECONDS = 300;
const CHUNK_SAMPLES = TARGET_RATE * CHUNK_SECONDS;
const BITRATE = 24_000;

export type PreparedChunk = { idx: number; startSeconds: number; durationSeconds: number; blob: Blob };
export type PrepareOptions = {
  onChunk: (c: PreparedChunk) => Promise<void>;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

export const ACCEPTED_RECORDING = ".mp4,.mov,.m4a,.mp3,.wav,video/mp4,video/quicktime,audio/mp4,audio/x-m4a,audio/mpeg,audio/wav,audio/x-wav";

const checkAbort = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException("Preparo cancelado.", "AbortError");
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** null = o navegador consegue; senão, o motivo (em português). */
export async function audioSupportProblem(): Promise<string | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") {
    return "Este navegador não consegue preparar o áudio. Use o Chrome ou o Edge atualizados.";
  }
  try {
    const s = await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: TARGET_RATE, numberOfChannels: 1, bitrate: BITRATE });
    return s.supported ? null : "Este navegador não comprime áudio em Opus. Use o Chrome ou o Edge atualizados.";
  } catch {
    return "Este navegador não consegue preparar o áudio. Use o Chrome ou o Edge atualizados.";
  }
}

/** Recebe áudio mono a 16 kHz e entrega pedaços Ogg Opus de 5 minutos. */
class ChunkEncoder {
  private encoder: AudioEncoder | null = null;
  private writer: OggOpusWriter | null = null;
  private error: unknown = null;
  private idx = 0;
  private inChunk = 0;

  constructor(private readonly onChunk: PrepareOptions["onChunk"]) {}

  private open() {
    this.writer = null;
    this.error = null;
    this.encoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (!this.writer) {
          let preSkip: number | undefined;
          const d = meta?.decoderConfig?.description;
          if (d) {
            const b = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
            if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 8)) === "OpusHead") preSkip = b[10] | (b[11] << 8);
          }
          this.writer = new OggOpusWriter({ channels: 1, inputRate: TARGET_RATE, preSkip });
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        this.writer.addPacket(data, chunk.duration ?? 20_000);
      },
      error: (e) => {
        this.error = e;
      },
    });
    this.encoder.configure({ codec: "opus", sampleRate: TARGET_RATE, numberOfChannels: 1, bitrate: BITRATE });
  }

  async push(samples: Float32Array) {
    let off = 0;
    while (off < samples.length) {
      if (!this.encoder) this.open();
      const n = Math.min(CHUNK_SAMPLES - this.inChunk, samples.length - off, TARGET_RATE);
      const data = new AudioData({
        format: "f32",
        sampleRate: TARGET_RATE,
        numberOfFrames: n,
        numberOfChannels: 1,
        timestamp: Math.round((this.inChunk * 1_000_000) / TARGET_RATE),
        data: samples.slice(off, off + n),
      });
      this.encoder!.encode(data);
      data.close();
      off += n;
      this.inChunk += n;
      while (this.encoder!.encodeQueueSize > 20) await tick(2);
      if (this.error) throw this.error;
      if (this.inChunk >= CHUNK_SAMPLES) await this.close();
    }
  }

  /** Fecha o pedaço atual e entrega. */
  async close() {
    if (!this.encoder) return;
    await this.encoder.flush();
    this.encoder.close();
    this.encoder = null;
    if (this.error) throw this.error;
    const seconds = this.inChunk / TARGET_RATE;
    const blob = this.writer?.finish();
    const idx = this.idx;
    this.idx++;
    this.inChunk = 0;
    this.writer = null;
    if (blob && seconds >= 0.5) {
      await this.onChunk({ idx, startSeconds: idx * CHUNK_SECONDS, durationSeconds: Math.round(seconds), blob });
    }
  }

  get chunks() {
    return this.idx;
  }
}

/** Que tipo de arquivo é (pelo conteúdo, não só pelo nome). */
export async function sniffFormat(file: Blob): Promise<"mp4" | "wav" | "mp3" | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length >= 8 && ["ftyp", "moov", "mdat", "wide", "free"].includes(tag(4))) return "mp4";
  if (tag(0) === "RIFF" && tag(8) === "WAVE") return "wav";
  if ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}

/** Prepara a gravação inteira. Devolve quantos pedaços e quantos segundos de áudio. */
export async function prepareRecording(file: File, opts: PrepareOptions) {
  const problem = await audioSupportProblem();
  if (problem) throw new Error(problem);
  const format = await sniffFormat(file);
  if (!format) throw new Error("Formato não aceito. Use vídeo MP4/MOV ou áudio M4A, MP3 ou WAV.");
  const enc = new ChunkEncoder(opts.onChunk);
  let seconds = 0;
  const push = async (mono16k: Float32Array) => {
    seconds += mono16k.length / TARGET_RATE;
    await enc.push(mono16k);
  };

  if (format === "mp4") await fromMp4(file, push, opts);
  else if (format === "wav") await fromWav(file, push, opts);
  else await fromMp3(file, push, opts);

  await enc.close();
  opts.onProgress?.(1);
  return { chunks: enc.chunks, durationSeconds: Math.round(seconds) };
}

type Push = (mono16k: Float32Array) => Promise<void>;

async function fromMp4(file: File, push: Push, opts: PrepareOptions) {
  const src = fileSource(file);
  const track = await readMp4AudioTrack(src);
  const config: AudioDecoderConfig = {
    codec: track.codec,
    sampleRate: track.sampleRate,
    numberOfChannels: track.channels,
    description: track.description,
  };
  const ok = await AudioDecoder.isConfigSupported(config).catch(() => ({ supported: false }));
  if (!ok.supported) throw new Error("O navegador não decodifica o áudio deste vídeo. Use o Chrome ou o Edge.");

  let resampler: StreamResampler | null = null;
  const ready: Float32Array[] = [];
  let decodeError: unknown = null;
  const decoder = new AudioDecoder({
    output: (ad) => {
      const chans: Float32Array[] = [];
      for (let c = 0; c < ad.numberOfChannels; c++) {
        const buf = new Float32Array(ad.numberOfFrames);
        ad.copyTo(buf, { planeIndex: c, format: "f32-planar" });
        chans.push(buf);
      }
      if (!resampler) resampler = new StreamResampler(ad.sampleRate, TARGET_RATE);
      ready.push(resampler.push(mixToMono(chans)));
      ad.close();
    },
    error: (e) => {
      decodeError = e;
    },
  });
  decoder.configure(config);
  const drain = async () => {
    while (ready.length) await push(ready.shift()!);
  };

  const n = track.sizes.length;
  const MAX_READ = 1024 * 1024;
  let i = 0;
  while (i < n) {
    checkAbort(opts.signal);
    // Lê amostras vizinhas de uma vez (até 1 MB).
    let j = i;
    let end = track.offsets[i] + track.sizes[i];
    while (j + 1 < n && track.offsets[j + 1] === end && end - track.offsets[i] + track.sizes[j + 1] <= MAX_READ) {
      j++;
      end += track.sizes[j];
    }
    const start = track.offsets[i];
    const bytes = await src.read(start, end - start);
    for (let k = i; k <= j; k++) {
      const o = track.offsets[k] - start;
      decoder.decode(
        new EncodedAudioChunk({ type: "key", timestamp: Math.round(track.times[k] * 1_000_000), data: bytes.subarray(o, o + track.sizes[k]) })
      );
    }
    i = j + 1;
    while (decoder.decodeQueueSize > 50) await tick(2);
    if (decodeError) throw decodeError;
    await drain();
    opts.onProgress?.(i / n);
  }
  await decoder.flush();
  decoder.close();
  if (decodeError) throw decodeError;
  await drain();
}

async function fromWav(file: File, push: Push, opts: PrepareOptions) {
  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const info = parseWavHeader(head, file.size);
  const frame = (info.bitsPerSample / 8) * info.channels;
  const step = frame * info.sampleRate * 10; // 10 s por leitura
  const resampler = new StreamResampler(info.sampleRate, TARGET_RATE);
  for (let o = 0; o < info.dataSize; o += step) {
    checkAbort(opts.signal);
    const len = Math.min(step, info.dataSize - o);
    const bytes = new Uint8Array(await file.slice(info.dataStart + o, info.dataStart + o + len).arrayBuffer());
    await push(resampler.push(mixToMono(decodeWavFrames(bytes, info))));
    opts.onProgress?.((o + len) / info.dataSize);
  }
}

async function fromMp3(file: File, push: Push, opts: PrepareOptions) {
  // O próprio navegador decodifica MP3 já em 16 kHz (OfflineAudioContext). Lê em fatias de
  // ~4 MB cortadas no começo de um quadro.
  const ctx = new OfflineAudioContext(1, 1, TARGET_RATE);
  const SLICE = 4 * 1024 * 1024;
  let pos = 0;
  let failures = 0;
  while (pos < file.size) {
    checkAbort(opts.signal);
    const buf = new Uint8Array(await file.slice(pos, Math.min(file.size, pos + SLICE + 16_384)).arrayBuffer());
    let cut = buf.length;
    if (pos + buf.length < file.size) {
      const sync = findMp3Sync(buf, SLICE);
      cut = sync > 0 ? sync : buf.length;
    }
    try {
      const audio = await ctx.decodeAudioData(buf.slice(0, cut).buffer);
      const chans = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
      await push(mixToMono(chans));
      failures = 0;
    } catch {
      if (++failures >= 3) throw new Error("Não foi possível ler este MP3. Tente exportar de novo ou use M4A/WAV.");
    }
    pos += cut;
    opts.onProgress?.(pos / file.size);
  }
}
