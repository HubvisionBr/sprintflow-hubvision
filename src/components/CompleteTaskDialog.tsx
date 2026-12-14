import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MinutesInput } from "@/components/MinutesInput";
import { parseMinutesInput } from "@/lib/work-time";

interface CompleteTaskDialogProps {
  open: boolean;
  taskTitle: string;
  /** "testing": envio para o QA (Testando) em vez de concluir. */
  mode?: "done" | "testing";
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  /** Minutos inteiros gastos na tarefa (> 0). */
  onConfirm: (actualMinutes: number) => void;
}

export function CompleteTaskDialog({
  open,
  taskTitle,
  mode = "done",
  loading,
  onOpenChange,
  onConfirm,
}: CompleteTaskDialogProps) {
  const testing = mode === "testing";
  const [minutes, setMinutes] = useState("");

  useEffect(() => {
    if (open) setMinutes("");
  }, [open]);

  const parsed = parseMinutesInput(minutes);
  const isValid = parsed != null && parsed > 0;

  const handleConfirm = () => {
    if (!isValid) return;
    onConfirm(parsed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{testing ? "Enviar para teste" : "Concluir tarefa"}</DialogTitle>
          <DialogDescription>
            {testing
              ? `Quanto tempo você gastou em "${taskTitle}"? O QA vai testar e aprovar.`
              : `Informe quantos minutos foram gastos em "${taskTitle}" para movê-la para Concluído.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="actual-minutes">Minutos gastos</Label>
          <MinutesInput
            id="actual-minutes"
            autoFocus
            value={minutes}
            onChange={setMinutes}
            onEnter={handleConfirm}
          />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={!isValid || loading}>
            {testing ? "Enviar para teste" : "Concluir tarefa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
