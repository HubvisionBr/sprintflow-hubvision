import { Link, useLocation } from "react-router-dom";
import { Mic } from "lucide-react";
import { useLiveRecorder } from "@/hooks/useLiveRecorder";
import { clock } from "@/lib/live-recorder";

/**
 * Fora da página do planning, a gravação continua: este aviso fica no canto da tela com o
 * tempo e o atalho para voltar aos controles.
 */
export function RecordingPill() {
  const live = useLiveRecorder();
  const { pathname } = useLocation();
  if (live.status === "idle" || pathname.startsWith("/planning")) return null;
  return (
    <Link
      to="/planning"
      className="no-print fixed bottom-[4.25rem] right-4 z-50 flex items-center gap-2 rounded-full border border-destructive/40 bg-card px-4 py-2 text-sm shadow-lg hover:bg-muted"
    >
      <span className="relative flex h-2.5 w-2.5" aria-hidden>
        {live.status === "recording" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive/60" />}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-destructive" />
      </span>
      <Mic className="h-4 w-4 text-destructive" />
      <span className="max-w-[12rem] truncate font-medium">{live.topic?.name}</span>
      <span className="font-mono tabular-nums text-muted-foreground">{clock(live.seconds)}</span>
    </Link>
  );
}
