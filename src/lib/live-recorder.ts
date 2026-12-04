import { toast } from "sonner";
import { CHUNK_SECONDS, audioSupportProblem } from "@/lib/audio/prepare";
import { OverlapChunker, SILENCE_LEVEL, levelOf, type LiveChunk } from "@/lib/audio/chunker";
import { encodeOggOpus } from "@/lib/audio/encode";
import { LIVE_RATE, startCapture, type Capture } from "@/lib/audio/live-capture";
import { listStoredChunks, removeStoredChunk, saveStoredChunk, storedKey, type StoredChunk } from "@/lib/audio/chunk-store";
import { createLiveRecording, queueRecording, transcribeNow, uploadChunk } from "@/lib/recording";

/**
 * Gravador da reunião dentro do SprintFlow (um só por página).
 *
 * Grava o microfone (e, se pedido, o som da aba do Meet) e divide em uma gravação por
 * projeto da pauta: "Próximo projeto" fecha a atual e abre a seguinte sem parar a captura.
 * A cada 5 minutos o pedaço é comprimido, guardado no computador (IndexedDB) e enviado; a
 * transcrição começa no servidor enquanto a reunião continua. Sem internet, os pedaços
 * esperam guardados e sobem quando ela volta.
 */

export const LIVE_OVERLAP_SECONDS = 2;

/** "12:34" ou "1:02:03". */
export function clock(seconds: number) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}
const RETRY_MS = 15_000;

export type LiveTopic = { planningId: string; projectId: string | null; name: string };

export type LiveState = {
  status: "idle" | "starting" | "recording" | "paused";
  topic: LiveTopic | null;
  recordingId: string | null;
  /** Segundos gravados no projeto atual. */
  seconds: number;
  /** Volume atual (0 a 1). */
  level: number;
  /** Há quantos segundos não chega som. */
  silentFor: number;
  tabAudio: boolean;
  /** A aba do Meet parou de ser compartilhada no meio. */
  tabLost: boolean;
  micLost: boolean;
  /** Pedaços prontos esperando para subir (todas as gravações). */
  pendingUploads: number;
  /** O último envio falhou (sem internet?): tenta de novo sozinho. */
  offline: boolean;
  /** Gravações encerradas que ainda estão terminando de subir. */
  finishing: { recordingId: string; name: string }[];
  /** Aumenta quando muda algo no banco (para a tela recarregar). */
  rev: number;
};

const initial: LiveState = {
  status: "idle",
  topic: null,
  recordingId: null,
  seconds: 0,
  level: 0,
  silentFor: 0,
  tabAudio: false,
  tabLost: false,
  micLost: false,
  pendingUploads: 0,
  offline: false,
  finishing: [],
  rev: 0,
};

type Segment = {
  topic: LiveTopic;
  recordingId: string;
  chunker: OverlapChunker;
  /** Fila de compressão dos pedaços desta gravação (um por vez, em ordem). */
  chain: Promise<void>;
};

let state: LiveState = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<LiveState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const bumpRev = () => set({ rev: state.rev + 1 });

export const liveRecorder = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  getState: () => state,
  start,
  next,
  pause,
  resume,
  stop,
  resendStored,
  isLive: (recordingId: string) => state.recordingId === recordingId || state.finishing.some((f) => f.recordingId === recordingId),
};

let capture: Capture | null = null;
let segment: Segment | null = null;
let lastUiUpdate = 0;
/** Áudio que chega enquanto a próxima gravação está sendo aberta (não se perde nada). */
let held: Float32Array[] = [];
let wakeLock: { release: () => Promise<void> } | null = null;

// ------------------------------------------------------------
// Envio (fila única, um pedaço por vez, com cópia no computador)
// ------------------------------------------------------------

const uploads = new Map<string, StoredChunk>();
let pumping = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const waiters = new Map<string, Array<() => void>>();

function enqueue(c: StoredChunk) {
  uploads.set(c.key, c);
  set({ pendingUploads: uploads.size });
  void pump();
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (const c of [...uploads.values()]) {
      try {
        await uploadChunk(c.planningId, c.recordingId, c);
      } catch {
        // Sem internet (ou o servidor falhou): tenta de novo daqui a pouco.
        set({ offline: true });
        if (!retryTimer) retryTimer = setTimeout(() => ((retryTimer = null), void pump()), RETRY_MS);
        return;
      }
      uploads.delete(c.key);
      await removeStoredChunk(c.key);
      set({ pendingUploads: uploads.size, offline: false });
      notifyUploaded(c.recordingId);
    }
  } finally {
    pumping = false;
  }
  if (uploads.size) void pump();
}

function notifyUploaded(recordingId: string) {
  if ([...uploads.values()].some((c) => c.recordingId === recordingId)) return;
  waiters.get(recordingId)?.forEach((w) => w());
  waiters.delete(recordingId);
}

/** Espera todos os pedaços desta gravação subirem. */
function uploadsDone(recordingId: string) {
  if (![...uploads.values()].some((c) => c.recordingId === recordingId)) return Promise.resolve();
  return new Promise<void>((resolve) => waiters.set(recordingId, [...(waiters.get(recordingId) ?? []), resolve]));
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void pump());
  // Fechar a página gravando ou com pedaço sem subir: o navegador pergunta antes.
  window.addEventListener("beforeunload", (e) => {
    if (state.status === "idle" && !uploads.size && !state.finishing.length) return;
    e.preventDefault();
    e.returnValue = "";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.status !== "idle") void keepScreenOn();
  });
}

/** Manda de novo os pedaços que ficaram guardados no computador (página fechada antes). */
export async function resendStored(planningId: string) {
  const stored = (await listStoredChunks()).filter((c) => c.planningId === planningId && !uploads.has(c.key));
  stored.forEach(enqueue);
  return stored.length;
}

/** Pedaços guardados no computador que ainda não subiram (fora os que já estão subindo). */
export async function storedChunksFor(planningId: string) {
  return (await listStoredChunks()).filter((c) => c.planningId === planningId && !uploads.has(c.key));
}

export async function discardStored(planningId: string) {
  for (const c of await storedChunksFor(planningId)) await removeStoredChunk(c.key);
}

// ------------------------------------------------------------
// Gravação
// ------------------------------------------------------------

async function keepScreenOn() {
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (wl) wakeLock = await wl.request("screen");
  } catch {
    // Sem permissão (aba em segundo plano): tenta de novo quando a aba voltar.
  }
}

const twoDigits = (n: number) => String(n).padStart(2, "0");
function recordingName(topic: LiveTopic) {
  const d = new Date();
  return `Gravação de ${topic.name} · ${twoDigits(d.getDate())}/${twoDigits(d.getMonth() + 1)} ${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`;
}

async function openSegment(topic: LiveTopic): Promise<Segment> {
  const rec = await createLiveRecording(topic.planningId, topic.projectId, recordingName(topic));
  bumpRev();
  return {
    topic,
    recordingId: rec.id,
    chunker: new OverlapChunker(LIVE_RATE, CHUNK_SECONDS, LIVE_OVERLAP_SECONDS),
    chain: Promise.resolve(),
  };
}

function handleChunk(seg: Segment, chunk: LiveChunk) {
  seg.chain = seg.chain.then(async () => {
    try {
      const blob = await encodeOggOpus(chunk.samples, LIVE_RATE);
      const stored: StoredChunk = {
        key: storedKey(seg.recordingId, chunk.idx),
        recordingId: seg.recordingId,
        planningId: seg.topic.planningId,
        projectId: seg.topic.projectId,
        idx: chunk.idx,
        startSeconds: chunk.startSeconds,
        durationSeconds: chunk.durationSeconds,
        blob,
        savedAt: Date.now(),
      };
      await saveStoredChunk(stored);
      enqueue(stored);
    } catch (e) {
      toast.error(`Não foi possível preparar um pedaço da gravação de ${seg.topic.name}: ${(e as Error)?.message ?? e}`);
    }
  });
}

function onSamples(block: Float32Array) {
  if (state.status === "starting" && capture) {
    held.push(block);
    return;
  }
  if (state.status !== "recording" || !segment) return;
  for (const chunk of segment.chunker.push(block)) handleChunk(segment, chunk);
  const level = levelOf(block);
  const silentFor = level < SILENCE_LEVEL ? state.silentFor + block.length / LIVE_RATE : 0;
  const now = performance.now();
  // A tela não precisa de mais que ~8 atualizações por segundo.
  if (now - lastUiUpdate > 120 || (silentFor === 0) !== (state.silentFor === 0)) {
    lastUiUpdate = now;
    set({ seconds: segment.chunker.seconds, level, silentFor });
  } else {
    state = { ...state, silentFor };
  }
}

/** Fecha a gravação do projeto (em segundo plano): último pedaço, envio e fila de transcrição. */
function closeSegment(seg: Segment) {
  const last = seg.chunker.flush();
  if (last) handleChunk(seg, last);
  const entry = { recordingId: seg.recordingId, name: seg.topic.name };
  set({ finishing: [...state.finishing, entry] });
  void (async () => {
    try {
      await seg.chain;
      await uploadsDone(seg.recordingId);
      const chunks = seg.chunker.chunks;
      if (!chunks) {
        toast.message(`A gravação de ${seg.topic.name} ficou vazia (menos de 1 segundo).`);
      } else {
        await queueRecording(seg.recordingId, { chunks, durationSeconds: Math.round(seg.chunker.seconds) });
        toast.success(`Gravação de ${seg.topic.name} enviada. A transcrição termina em instantes.`);
        transcribeNow().catch(() => undefined);
      }
    } catch (e) {
      toast.error(`A gravação de ${seg.topic.name} não terminou de fechar: ${(e as Error)?.message ?? e}`);
    } finally {
      set({ finishing: state.finishing.filter((f) => f.recordingId !== entry.recordingId) });
      bumpRev();
    }
  })();
}

async function start(topic: LiveTopic, opts: { includeTab: boolean }) {
  if (state.status !== "idle") throw new Error("Já tem uma gravação acontecendo. Encerre ou use “Próximo projeto”.");
  const problem = await audioSupportProblem();
  if (problem) throw new Error(problem);
  set({ ...initial, rev: state.rev, finishing: state.finishing, pendingUploads: uploads.size, offline: state.offline, status: "starting", topic });
  try {
    capture = await startCapture({
      includeTab: opts.includeTab,
      onSamples,
      onTabEnded: () => {
        set({ tabLost: true, tabAudio: false });
        toast.warning("O som da aba do Meet parou de ser compartilhado. A gravação continua só com o microfone.");
      },
      onMicEnded: () => {
        set({ micLost: true });
        toast.error("O microfone foi desligado ou desconectado.");
      },
    });
    segment = await openSegment(topic);
    held = [];
    set({ status: "recording", recordingId: segment.recordingId, tabAudio: capture.hasTab });
    void keepScreenOn();
  } catch (e) {
    capture?.stop();
    capture = null;
    segment = null;
    set({ status: "idle", topic: null, recordingId: null });
    throw e;
  }
}

/** Encerra o projeto atual e já começa a gravar o próximo, sem parar a captura. */
async function next(topic: LiveTopic) {
  if (!segment || state.status === "idle") return start(topic, { includeTab: false });
  const previous = segment;
  segment = null;
  set({ status: "starting", topic });
  closeSegment(previous);
  try {
    segment = await openSegment(topic);
    set({ status: "recording", topic, recordingId: segment.recordingId, seconds: 0, silentFor: 0 });
    const backlog = held;
    held = [];
    backlog.forEach(onSamples);
  } catch (e) {
    stopCapture();
    throw e;
  }
}

function pause() {
  if (state.status === "recording") set({ status: "paused", level: 0, silentFor: 0 });
}

function resume() {
  if (state.status === "paused") set({ status: "recording" });
}

function stopCapture() {
  held = [];
  capture?.stop();
  capture = null;
  wakeLock?.release().catch(() => undefined);
  wakeLock = null;
  set({ status: "idle", topic: null, recordingId: null, seconds: 0, level: 0, silentFor: 0, tabAudio: false, tabLost: false, micLost: false });
}

/** Encerra a gravação: o projeto atual fecha e o microfone é liberado. */
function stop() {
  const seg = segment;
  segment = null;
  stopCapture();
  if (seg) closeSegment(seg);
}
