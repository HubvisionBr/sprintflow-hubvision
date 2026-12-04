/**
 * Corta o áudio gravado ao vivo em pedaços de tamanho fixo, cada um começando um pouco
 * antes do fim do anterior (sobreposição), para nenhuma palavra ser cortada no meio.
 * Sem navegador: dá para testar.
 *
 *   pedaço 0: 0 s → 300 s
 *   pedaço 1: 298 s → 598 s   (2 s repetidos)
 *   pedaço 2: 596 s → 896 s ...
 */

export type LiveChunk = { idx: number; startSeconds: number; durationSeconds: number; samples: Float32Array };

export class OverlapChunker {
  private pending: Float32Array[] = [];
  private len = 0;
  /** Posição (em amostras) do começo do que está em `pending`. */
  private start = 0;
  private total = 0;
  private idx = 0;
  private readonly chunkLen: number;
  private readonly overlapLen: number;

  constructor(
    readonly rate: number,
    chunkSeconds: number,
    overlapSeconds: number
  ) {
    this.chunkLen = Math.round(rate * chunkSeconds);
    this.overlapLen = Math.min(Math.round(rate * overlapSeconds), this.chunkLen - 1);
  }

  /** Recebe mais áudio; devolve os pedaços que ficaram completos. */
  push(input: Float32Array): LiveChunk[] {
    if (!input.length) return [];
    this.pending.push(input);
    this.len += input.length;
    this.total += input.length;
    const out: LiveChunk[] = [];
    while (this.len >= this.chunkLen) {
      const all = this.joined();
      out.push(this.make(all.slice(0, this.chunkLen)));
      const keepFrom = this.chunkLen - this.overlapLen;
      const rest = all.slice(keepFrom);
      this.pending = [rest];
      this.len = rest.length;
      this.start += keepFrom;
    }
    return out;
  }

  /**
   * Fecha o último pedaço (ao encerrar). Nada novo além da sobreposição, ou menos de
   * `minSeconds` de áudio novo: não há pedaço.
   */
  flush(minSeconds = 0.5): LiveChunk | null {
    const fresh = this.idx === 0 ? this.len : this.len - this.overlapLen;
    if (fresh < this.rate * minSeconds) {
      this.pending = [];
      this.len = 0;
      return null;
    }
    const chunk = this.make(this.joined());
    this.pending = [];
    this.len = 0;
    return chunk;
  }

  /** Segundos de áudio recebidos até agora. */
  get seconds() {
    return this.total / this.rate;
  }

  /** Pedaços já entregues. */
  get chunks() {
    return this.idx;
  }

  private joined() {
    if (this.pending.length === 1) return this.pending[0];
    const all = new Float32Array(this.len);
    let o = 0;
    for (const p of this.pending) {
      all.set(p, o);
      o += p.length;
    }
    this.pending = [all];
    return all;
  }

  private make(samples: Float32Array): LiveChunk {
    return {
      idx: this.idx++,
      startSeconds: Math.round(this.start / this.rate),
      durationSeconds: Math.max(1, Math.round(samples.length / this.rate)),
      samples,
    };
  }
}

/** Volume (0 a 1) de um trecho de áudio, para o medidor e o aviso de silêncio. */
export function levelOf(samples: Float32Array) {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  // RMS em escala "de ouvido": fala normal fica no meio do medidor.
  return Math.min(1, Math.sqrt(sum / samples.length) * 6);
}

/** Abaixo disso, conta como silêncio (microfone mudo ou desligado). */
export const SILENCE_LEVEL = 0.02;
