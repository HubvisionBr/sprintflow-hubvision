import { StreamResampler } from "@/lib/audio/pcm";

/**
 * Captura o áudio da reunião no navegador: o microfone e, se pedido, o som da aba do Meet
 * (compartilhamento de aba do Chrome/Edge com "Compartilhar áudio da aba"). Os dois são
 * somados, viram mono e chegam em `onSamples` já a 16 kHz, em blocos de ~0,25 s.
 */

export const LIVE_RATE = 16_000;

export type Capture = {
  /** O som da aba do Meet está entrando junto. */
  readonly hasTab: boolean;
  stop: () => void;
};

export type CaptureOptions = {
  includeTab: boolean;
  onSamples: (mono16k: Float32Array) => void;
  /** A pessoa parou de compartilhar a aba (a gravação segue só com o microfone). */
  onTabEnded?: () => void;
  /** O microfone foi desligado ou desconectado. */
  onMicEnded?: () => void;
};

// Soma o que chega (microfone + aba) e manda para a página em blocos de 4096 amostras.
const TAP_WORKLET = `
class SprintFlowTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      const chs = input.length, len = input[0].length;
      for (let i = 0; i < len; i++) {
        let s = 0;
        for (let c = 0; c < chs; c++) s += input[c][i];
        this.buf[this.n++] = s / chs;
        if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(4096); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor("sprintflow-tap", SprintFlowTap);
`;

/** Texto em português para os erros de permissão e de aparelho. */
export function captureErrorMessage(e: unknown, what: "mic" | "tab") {
  const name = (e as { name?: string })?.name;
  if (what === "tab") {
    if (name === "NotAllowedError") return "O compartilhamento da aba do Meet foi cancelado.";
    return (e as Error)?.message || "Não foi possível pegar o som da aba do Meet.";
  }
  if (name === "NotAllowedError" || name === "SecurityError")
    return "O navegador não deixou usar o microfone. Clique no cadeado ao lado do endereço do site e permita o microfone.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Nenhum microfone encontrado. Conecte um microfone e tente de novo.";
  if (name === "NotReadableError") return "O microfone está sendo usado por outro programa. Feche o outro programa e tente de novo.";
  return (e as Error)?.message || "Não foi possível usar o microfone.";
}

export async function startCapture(opts: CaptureOptions): Promise<Capture> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador não grava áudio. Use o Chrome ou o Edge atualizados.");

  let mic: MediaStream;
  try {
    mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (e) {
    throw new Error(captureErrorMessage(e, "mic"));
  }

  let tab: MediaStream | null = null;
  if (opts.includeTab) {
    try {
      tab = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        // Chrome: mostra as abas primeiro e já deixa "compartilhar áudio" marcado.
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
        systemAudio: "include",
        surfaceSwitching: "include",
      } as DisplayMediaStreamOptions);
    } catch (e) {
      mic.getTracks().forEach((t) => t.stop());
      throw new Error(captureErrorMessage(e, "tab"));
    }
    if (!tab.getAudioTracks().length) {
      tab.getTracks().forEach((t) => t.stop());
      mic.getTracks().forEach((t) => t.stop());
      throw new Error('O som da aba não veio. Ao escolher a aba do Meet, deixe marcado "Compartilhar áudio da aba".');
    }
    // Só o som interessa; o vídeo fica parado (desligar a faixa pode encerrar o compartilhamento).
    tab.getVideoTracks().forEach((t) => (t.enabled = false));
  }

  // 16 kHz direto no AudioContext (o navegador converte); se não der, converte aqui.
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: LIVE_RATE });
  } catch {
    ctx = new AudioContext();
  }
  const resampler = ctx.sampleRate === LIVE_RATE ? null : new StreamResampler(ctx.sampleRate, LIVE_RATE);

  const url = URL.createObjectURL(new Blob([TAP_WORKLET], { type: "application/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const tap = new AudioWorkletNode(ctx, "sprintflow-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
  tap.port.onmessage = (ev: MessageEvent<Float32Array>) => {
    const block = resampler ? resampler.push(ev.data) : ev.data;
    if (block.length) opts.onSamples(block);
  };
  // O nó precisa estar ligado à saída para rodar; volume zero para não tocar nada.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  tap.connect(mute).connect(ctx.destination);

  const sources: MediaStreamAudioSourceNode[] = [ctx.createMediaStreamSource(mic)];
  if (tab) sources.push(ctx.createMediaStreamSource(new MediaStream(tab.getAudioTracks())));
  sources.forEach((s) => s.connect(tap));
  if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);

  let stopped = false;
  mic.getAudioTracks()[0]?.addEventListener("ended", () => !stopped && opts.onMicEnded?.());
  tab?.getAudioTracks()[0]?.addEventListener("ended", () => !stopped && opts.onTabEnded?.());

  return {
    hasTab: !!tab,
    stop: () => {
      stopped = true;
      tap.port.onmessage = null;
      sources.forEach((s) => s.disconnect());
      tap.disconnect();
      mic.getTracks().forEach((t) => t.stop());
      tab?.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => undefined);
    },
  };
}
