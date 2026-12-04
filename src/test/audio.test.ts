import { describe, expect, it } from "vitest";
import { OggOpusWriter, lacing, oggCrc, oggPage } from "@/lib/audio/ogg-opus";
import { parseMoov, readMp4AudioTrack, type ByteSource } from "@/lib/audio/mp4-audio";
import { StreamResampler, decodeWavFrames, findMp3Sync, mixToMono, parseWavHeader } from "@/lib/audio/pcm";

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const u32 = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0);
  return b;
};
const u16 = (n: number) => {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n);
  return b;
};
const box = (type: string, ...body: Uint8Array[]) => {
  const inner = concat(...body);
  return concat(u32(8 + inner.length), ascii(type), inner);
};
const full = (type: string, ...body: Uint8Array[]) => box(type, new Uint8Array(4), ...body);

describe("Ogg Opus", () => {
  it("CRC do Ogg bate com o valor de referência", () => {
    expect(oggCrc(ascii("123456789")).toString(16)).toBe("89a1897f");
  });

  it("lacing divide o pacote em segmentos de 255", () => {
    expect(lacing(10)).toEqual([10]);
    expect(lacing(255)).toEqual([255, 0]);
    expect(lacing(600)).toEqual([255, 255, 90]);
  });

  it("página tem cabeçalho, segmentos e CRC conferível", () => {
    const page = oggPage([new Uint8Array([1, 2, 3])], 960n, 7, 2, 0);
    expect(String.fromCharCode(...page.subarray(0, 4))).toBe("OggS");
    const v = new DataView(page.buffer);
    expect(v.getBigInt64(6, true)).toBe(960n);
    expect(v.getUint32(14, true)).toBe(7);
    expect(v.getUint32(18, true)).toBe(2);
    expect(page[26]).toBe(1);
    expect(page[27]).toBe(3);
    const crc = v.getUint32(22, true);
    const zeroed = page.slice();
    new DataView(zeroed.buffer).setUint32(22, 0, true);
    expect(oggCrc(zeroed)).toBe(crc);
  });

  it("arquivo começa com OpusHead e termina com a marca de fim e a posição certa", async () => {
    const w = new OggOpusWriter({ channels: 1, inputRate: 16000, preSkip: 312, serial: 1 });
    for (let i = 0; i < 120; i++) w.addPacket(new Uint8Array(60).fill(i), 20_000);
    const bytes = w.finishBytes();
    expect(String.fromCharCode(...bytes.subarray(28, 36))).toBe("OpusHead");
    let last = 0;
    for (let i = 0; i + 4 < bytes.length; i++) {
      if (bytes[i] === 0x4f && bytes[i + 1] === 0x67 && bytes[i + 2] === 0x67 && bytes[i + 3] === 0x53) last = i;
    }
    expect(bytes[last + 5] & 0x04).toBe(4);
    expect(new DataView(bytes.buffer).getBigInt64(last + 6, true)).toBe(312n + 120n * 960n);
  });
});

/** MP4 mínimo: ftyp, mdat com 3 amostras de áudio e moov no fim (como o Meet pode gravar). */
function makeMp4() {
  const asc = new Uint8Array([0x11, 0x90]); // AAC LC, 48 kHz, 2 canais
  const esds = full(
    "esds",
    new Uint8Array([0x03, 23, 0, 1, 0, 0x04, 15, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x05, 2]),
    asc,
    new Uint8Array([0x06, 1, 2])
  );
  const mp4a = box("mp4a", new Uint8Array(6), u16(1), new Uint8Array(8), u16(2), u16(16), new Uint8Array(4), u32(48000 * 65536), esds);
  const ftyp = box("ftyp", ascii("isom"), u32(0), ascii("isom"));
  const samples = [new Uint8Array([1, 1, 1]), new Uint8Array([2, 2]), new Uint8Array([3, 3, 3, 3])];
  const mdat = box("mdat", ...samples);
  const firstSample = ftyp.length + 8;
  const stbl = box(
    "stbl",
    full("stsd", u32(1), mp4a),
    full("stts", u32(1), u32(3), u32(1024)),
    full("stsz", u32(0), u32(3), u32(3), u32(2), u32(4)),
    full("stsc", u32(1), u32(1), u32(3), u32(1)),
    full("stco", u32(1), u32(firstSample))
  );
  const mdhd = full("mdhd", u32(0), u32(0), u32(48000), u32(3072), u32(0));
  const hdlr = full("hdlr", u32(0), ascii("soun"), new Uint8Array(12), ascii("Sound"), new Uint8Array(1));
  const vide = box("trak", box("mdia", full("hdlr", u32(0), ascii("vide"), new Uint8Array(13))));
  const moov = box("moov", vide, box("trak", box("mdia", mdhd, hdlr, box("minf", stbl))));
  return { bytes: concat(ftyp, mdat, moov), firstSample };
}

describe("MP4: áudio sem abrir o arquivo inteiro", () => {
  it("acha a moov no fim, a faixa de som e as amostras", async () => {
    const { bytes, firstSample } = makeMp4();
    const src: ByteSource = { size: bytes.length, read: async (o, l) => bytes.slice(o, o + l) };
    const t = await readMp4AudioTrack(src);
    expect(t.codec).toBe("mp4a.40.2");
    expect(t.sampleRate).toBe(48000);
    expect(t.channels).toBe(2);
    expect([...t.description]).toEqual([0x11, 0x90]);
    expect(t.durationSeconds).toBeCloseTo(0.064, 3);
    expect([...t.sizes]).toEqual([3, 2, 4]);
    expect([...t.offsets]).toEqual([firstSample, firstSample + 3, firstSample + 5]);
    expect([...t.times].map((x) => Math.round(x * 48000))).toEqual([0, 1024, 2048]);
  });

  it("arquivo sem áudio devolve vazio", () => {
    const moov = box("moov", box("trak", box("mdia", full("hdlr", u32(0), ascii("vide"), new Uint8Array(13)))));
    expect(parseMoov(moov)).toBeNull();
  });
});

describe("PCM", () => {
  it("junta canais e muda a taxa sem emendas", () => {
    expect([...mixToMono([new Float32Array([1, 0]), new Float32Array([0, 1])])]).toEqual([0.5, 0.5]);
    const r = new StreamResampler(48000, 16000);
    const a = r.push(new Float32Array(4800).fill(0.25));
    const b = r.push(new Float32Array(4801).fill(0.25));
    expect(a.length + b.length).toBe(3200);
    expect(Math.max(...a, ...b)).toBeCloseTo(0.25, 5);
    const up = new StreamResampler(8000, 16000).push(new Float32Array(800).fill(0.5));
    expect(up.length).toBeGreaterThan(1500);
  });

  it("lê WAV PCM 16 bits estéreo", () => {
    const data = new Uint8Array(8);
    const dv = new DataView(data.buffer);
    dv.setInt16(0, 16384, true);
    dv.setInt16(2, -16384, true);
    dv.setInt16(4, 32767, true);
    dv.setInt16(6, 0, true);
    const header = new Uint8Array(44);
    const hv = new DataView(header.buffer);
    header.set(ascii("RIFF"), 0);
    hv.setUint32(4, 36 + data.length, true);
    header.set(ascii("WAVEfmt "), 8);
    hv.setUint32(16, 16, true);
    hv.setUint16(20, 1, true);
    hv.setUint16(22, 2, true);
    hv.setUint32(24, 44100, true);
    hv.setUint32(28, 44100 * 4, true);
    hv.setUint16(32, 4, true);
    hv.setUint16(34, 16, true);
    header.set(ascii("data"), 36);
    hv.setUint32(40, data.length, true);
    const info = parseWavHeader(header, 44 + data.length);
    expect(info).toMatchObject({ format: 1, channels: 2, sampleRate: 44100, bitsPerSample: 16, dataStart: 44, dataSize: 8 });
    const [l, r] = decodeWavFrames(data, info);
    expect([...l]).toEqual([0.5, 32767 / 32768]);
    expect([...r]).toEqual([-0.5, 0]);
  });

  it("acha o começo de um quadro MP3", () => {
    expect(findMp3Sync(new Uint8Array([0, 0xff, 0x00, 0xff, 0xfb, 0x90]), 0)).toBe(3);
    expect(findMp3Sync(new Uint8Array([0, 1, 2]), 0)).toBe(-1);
  });
});
