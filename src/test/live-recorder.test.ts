import { describe, expect, it } from "vitest";
import { OverlapChunker, SILENCE_LEVEL, levelOf } from "@/lib/audio/chunker";
import { clock } from "@/lib/live-recorder";

// Taxa pequena para o teste: 10 amostras por segundo, pedaços de 30 s com 2 s repetidos.
const RATE = 10;
const ramp = (from: number, n: number) => Float32Array.from({ length: n }, (_, i) => from + i);

describe("pedaços da gravação ao vivo", () => {
  it("corta em pedaços fixos, cada um começando 2 s antes do fim do anterior", () => {
    const c = new OverlapChunker(RATE, 30, 2);
    const out = [];
    // 70 s chegando em blocos de 2,5 s (como o microfone entrega).
    for (let s = 0; s < 700; s += 25) out.push(...c.push(ramp(s, 25)));
    expect(out.map((x) => [x.idx, x.startSeconds, x.durationSeconds])).toEqual([
      [0, 0, 30],
      [1, 28, 30],
    ]);
    // O pedaço 1 repete exatamente os 2 últimos segundos do pedaço 0.
    expect(Array.from(out[1].samples.subarray(0, 20))).toEqual(Array.from(out[0].samples.subarray(280, 300)));
    expect(out[1].samples[0]).toBe(280);
    const last = c.flush()!;
    expect([last.idx, last.startSeconds, last.durationSeconds]).toEqual([2, 56, 14]);
    expect(last.samples[last.samples.length - 1]).toBe(699);
    expect(c.chunks).toBe(3);
    expect(c.seconds).toBe(70);
  });

  it("bloco grande de uma vez também sai certo", () => {
    const c = new OverlapChunker(RATE, 30, 2);
    const out = c.push(ramp(0, 1000));
    expect(out.map((x) => x.startSeconds)).toEqual([0, 28, 56]);
    expect(out.every((x) => x.samples.length === 300)).toBe(true);
  });

  it("no fim, só a sobreposição (sem fala nova) não vira pedaço", () => {
    const c = new OverlapChunker(RATE, 30, 2);
    c.push(ramp(0, 300)); // fecha o pedaço 0 e guarda 2 s
    expect(c.flush()).toBeNull();
    expect(c.chunks).toBe(1);
  });

  it("gravação curtíssima (menos de meio segundo) fica vazia", () => {
    const c = new OverlapChunker(RATE, 30, 2);
    c.push(ramp(0, 3));
    expect(c.flush()).toBeNull();
    const d = new OverlapChunker(RATE, 30, 2);
    d.push(ramp(0, 40));
    expect(d.flush()).toMatchObject({ idx: 0, startSeconds: 0, durationSeconds: 4 });
  });
});

describe("medidor e relógio", () => {
  it("silêncio fica abaixo do limite e fala acima", () => {
    expect(levelOf(new Float32Array(100))).toBe(0);
    expect(levelOf(new Float32Array(100).fill(0.001))).toBeLessThan(SILENCE_LEVEL);
    const speech = Float32Array.from({ length: 1600 }, (_, i) => 0.1 * Math.sin(i / 3));
    expect(levelOf(speech)).toBeGreaterThan(0.3);
    expect(levelOf(new Float32Array(10).fill(1))).toBe(1);
  });

  it("tempo de gravação", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(754.9)).toBe("12:34");
    expect(clock(3723)).toBe("1:02:03");
  });
});
