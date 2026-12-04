import { describe, expect, it } from "vitest";
import { chunkText, clock, openaiBase, wantsSegments } from "../../supabase/functions/planning-transcribe/providers";
import { chunkSummary, durationLabel } from "@/lib/recording";

describe("transcrição por pedaços", () => {
  it("horário da reunião inteira", () => {
    expect(clock(0)).toBe("00:00:00");
    expect(clock(3725.9)).toBe("01:02:05");
  });

  it("trechos do Whisper ganham o início do pedaço", () => {
    const text = chunkText(1200, {
      text: "",
      segments: [
        { start: 0, text: " Bom dia." },
        { start: 65.4, text: "Ana fica com o login." },
        { start: 70, text: "  " },
      ],
    });
    expect(text).toBe("[00:20:00] Bom dia.\n[00:21:05] Ana fica com o login.");
  });

  it("tempos [mm:ss] do Gemini são somados; sem tempo, a linha ganha o início", () => {
    expect(chunkText(600, { text: "[00:05] Jean: oi\n[01:10] Ana: tudo", segments: null })).toBe(
      "[00:10:05] Jean: oi\n[00:11:10] Ana: tudo"
    );
    expect(chunkText(3600, { text: "Sem marcação nenhuma.", segments: null })).toBe("[01:00:00] Sem marcação nenhuma.");
    expect(chunkText(0, { text: "  ", segments: null })).toBe("");
  });

  it("endereço e formato por fornecedor", () => {
    expect(openaiBase({ provider: "openai", baseUrl: null })).toBe("https://api.openai.com/v1");
    expect(openaiBase({ provider: "openai_compatible", baseUrl: "https://api.groq.com/openai/v1/" })).toBe(
      "https://api.groq.com/openai/v1"
    );
    expect(() => openaiBase({ provider: "openai_compatible", baseUrl: "http://x" })).toThrow();
    expect(wantsSegments("whisper-1")).toBe(true);
    expect(wantsSegments("gpt-4o-mini-transcribe")).toBe(false);
  });

  it("resumo da fila e duração", () => {
    expect(
      chunkSummary([
        { status: "done", attempts: 1 },
        { status: "uploaded", attempts: 0 },
        { status: "error", attempts: 1 },
        { status: "error", attempts: 3 },
      ])
    ).toEqual({ done: 1, waiting: 2, failed: 1, total: 4 });
    expect(durationLabel(45 * 60)).toBe("45 min");
    expect(durationLabel(3 * 3600 + 58 * 60)).toBe("3h 58min");
    expect(durationLabel(7200)).toBe("2h");
  });
});
