import { useState } from "react";
import { Headphones, Mic, MonitorSpeaker } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notifyError } from "@/lib/errors";
import { liveRecorder, type LiveTopic } from "@/lib/live-recorder";

const TAB_PREF = "sprintflow:gravar-aba-meet";
const readPref = () => {
  try {
    return localStorage.getItem(TAB_PREF) === "1";
  } catch {
    return false;
  }
};

/** Antes de gravar: escolhe se o som da aba do Meet entra junto com o microfone. */
export function StartRecordingDialog({
  open,
  onOpenChange,
  topic,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  topic: LiveTopic;
}) {
  const [includeTab, setIncludeTab] = useState(readPref);
  const [starting, setStarting] = useState(false);

  const begin = async () => {
    try {
      localStorage.setItem(TAB_PREF, includeTab ? "1" : "0");
    } catch {
      // sem armazenamento: só não lembra a escolha
    }
    setStarting(true);
    try {
      await liveRecorder.start(topic, { includeTab });
      onOpenChange(false);
    } catch (e) {
      notifyError(e, "Não foi possível começar a gravar.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !starting && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-destructive" /> Gravar {topic.name}
          </DialogTitle>
          <DialogDescription>
            O áudio sobe em pedaços de 5 minutos enquanto vocês conversam e a IA já vai transcrevendo. Quando acabar o assunto, use{" "}
            <strong>Próximo</strong> para passar ao projeto seguinte da pauta sem parar.
          </DialogDescription>
        </DialogHeader>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40">
          <Checkbox checked={includeTab} onCheckedChange={(v) => setIncludeTab(v === true)} className="mt-0.5" />
          <span className="space-y-1 text-sm">
            <span className="flex items-center gap-1.5 font-medium">
              <MonitorSpeaker className="h-4 w-4" /> Incluir o som da aba do Meet
            </span>
            <span className="block text-xs text-muted-foreground">
              Para reunião online: grava também quem está do outro lado. O navegador vai pedir para escolher a aba do Meet; deixe marcado{" "}
              <em>Compartilhar áudio da aba</em>.
            </span>
            {includeTab && (
              <span className="flex items-start gap-1.5 text-xs text-warning">
                <Headphones className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Use fone de ouvido: sem ele, o microfone também pega o som do Meet e as falas ficam
                repetidas.
              </span>
            )}
          </span>
        </label>

        <p className="text-xs text-muted-foreground">
          Deixe esta página aberta durante a reunião (pode trocar de aba). O navegador vai pedir permissão para usar o microfone.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={starting}>
            Cancelar
          </Button>
          <Button onClick={begin} disabled={starting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            <Mic className="mr-1.5 h-4 w-4" /> {starting ? "Abrindo o microfone..." : "Começar a gravar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
