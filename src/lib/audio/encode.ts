import { OggOpusWriter } from "@/lib/audio/ogg-opus";

const BITRATE = 24_000;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/**
 * Comprime um trecho de áudio mono (já na taxa `rate`) em Ogg Opus, no navegador
 * (WebCodecs). Usado pelo gravador ao vivo para cada pedaço de 5 minutos.
 */
export async function encodeOggOpus(samples: Float32Array, rate: number): Promise<Blob> {
  let writer: OggOpusWriter | null = null;
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      if (!writer) {
        let preSkip: number | undefined;
        const d = meta?.decoderConfig?.description;
        if (d) {
          const b = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
          if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 8)) === "OpusHead") preSkip = b[10] | (b[11] << 8);
        }
        writer = new OggOpusWriter({ channels: 1, inputRate: rate, preSkip });
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      writer.addPacket(data, chunk.duration ?? 20_000);
    },
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure({ codec: "opus", sampleRate: rate, numberOfChannels: 1, bitrate: BITRATE });

  // Entrega em fatias de 1 s para não encher a fila do codificador.
  for (let off = 0; off < samples.length; off += rate) {
    const n = Math.min(rate, samples.length - off);
    const data = new AudioData({
      format: "f32",
      sampleRate: rate,
      numberOfFrames: n,
      numberOfChannels: 1,
      timestamp: Math.round((off * 1_000_000) / rate),
      data: samples.slice(off, off + n),
    });
    encoder.encode(data);
    data.close();
    while (encoder.encodeQueueSize > 20) await tick(2);
    if (failure) break;
  }
  await encoder.flush().catch((e) => (failure ??= e));
  encoder.close();
  if (failure) throw failure;
  if (!writer) throw new Error("Não foi possível comprimir o áudio.");
  return (writer as OggOpusWriter).finish();
}
