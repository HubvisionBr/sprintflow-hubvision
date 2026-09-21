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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface CompleteTaskDialogProps {
  open: boolean;
  taskTitle: string;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (actualHours: number) => void;
}

export function CompleteTaskDialog({
  open,
  taskTitle,
  loading,
  onOpenChange,
  onConfirm,
}: CompleteTaskDialogProps) {
  const [hours, setHours] = useState("");

  useEffect(() => {
    if (open) setHours("");
  }, [open]);

  const parsed = parseFloat(hours.replace(",", "."));
  const isValid = hours.trim() !== "" && !Number.isNaN(parsed) && parsed > 0;

  const handleConfirm = () => {
    if (!isValid) return;
    onConfirm(parsed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Concluir tarefa</DialogTitle>
          <DialogDescription>
            Informe quantas horas foram gastas em "{taskTitle}" para movê-la para Concluído.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="actual-hours">Horas gastas</Label>
          <Input
            id="actual-hours"
            type="number"
            min="0.1"
            step="0.1"
            inputMode="decimal"
            autoFocus
            placeholder="Ex: 4.5"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirm();
            }}
          />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={!isValid || loading}>
            Concluir tarefa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
