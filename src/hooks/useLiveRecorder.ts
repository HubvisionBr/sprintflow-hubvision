import { useSyncExternalStore } from "react";
import { liveRecorder, type LiveState } from "@/lib/live-recorder";

/** Estado do gravador da reunião (atualiza a tela enquanto grava). */
export function useLiveRecorder(): LiveState {
  return useSyncExternalStore(liveRecorder.subscribe, liveRecorder.getState, liveRecorder.getState);
}
