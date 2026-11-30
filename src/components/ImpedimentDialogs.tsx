import { useEffect, useState } from "react";
import { Ban, CheckCircle2, ClipboardList } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MinutesInput } from "@/components/MinutesInput";
import { statusLabels } from "@/lib/task-constants";
import { parseMinutesInput } from "@/lib/work-time";
import {
  IMPEDIMENT_CATEGORIES,
  JUSTIFICATION_MAX,
  JUSTIFICATION_MIN,
  blockedForLabel,
  defaultDemandTitle,
  impedimentCategoryLabel,
  type DemandDraft,
  type Impediment,
  type ImpedimentCategory,
} from "@/lib/impediments";

/** Membros do projeto que podem receber a demanda. */
export type DemandMember = { id: string; label: string };

/** Responsável + título da demanda (usado ao impedir e ao criar a demanda depois). */
function DemandFields({
  members,
  assigneeId,
  onAssignee,
  title,
  onTitle,
}: {
  members: DemandMember[];
  assigneeId: string;
  onAssignee: (id: string) => void;
  title: string;
  onTitle: (t: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Responsável</Label>
        <Select value={assigneeId} onValueChange={onAssignee}>
          <SelectTrigger>
            <SelectValue placeholder="Quem vai resolver?" />
          </SelectTrigger>
          <SelectContent>
            {members.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="demand-title">Título da demanda</Label>
        <Input id="demand-title" maxLength={160} value={title} onChange={(e) => onTitle(e.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">
        A demanda vai para o backlog do projeto, com o responsável escolhido. Quando ela for concluída, esta tarefa
        destrava sozinha.
      </p>
    </div>
  );
}

/** Janela "Sinalizar impedimento": motivo + justificativa obrigatória e, se quiser, a demanda. */
export function BlockTaskDialog({
  open,
  taskTitle,
  members = [],
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskTitle: string;
  /** Membros do projeto. Sem membros, a opção de criar demanda não aparece. */
  members?: DemandMember[];
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (category: ImpedimentCategory, justification: string, demand: DemandDraft | null) => void;
}) {
  const [category, setCategory] = useState<ImpedimentCategory>("person");
  const [justification, setJustification] = useState("");
  const [withDemand, setWithDemand] = useState(false);
  const [assigneeId, setAssigneeId] = useState("");
  const [demandTitle, setDemandTitle] = useState("");

  useEffect(() => {
    if (open) {
      setCategory("person");
      setJustification("");
      setWithDemand(false);
      setAssigneeId("");
      setDemandTitle(defaultDemandTitle(taskTitle));
    }
  }, [open, taskTitle]);

  const length = justification.trim().length;
  const demandValid = !withDemand || (!!assigneeId && demandTitle.trim().length >= 3);
  const valid = length >= JUSTIFICATION_MIN && length <= JUSTIFICATION_MAX && demandValid;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-destructive" /> Sinalizar impedimento
          </DialogTitle>
          <DialogDescription>
            Por que "{taskTitle}" não consegue avançar? A tarefa vai para a coluna Impedida até alguém resolver.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Motivo</Label>
            <RadioGroup
              value={category}
              onValueChange={(v) => setCategory(v as ImpedimentCategory)}
              className="grid gap-1.5 sm:grid-cols-2"
            >
              {IMPEDIMENT_CATEGORIES.map((c) => (
                <Label
                  key={c.value}
                  htmlFor={`imp-${c.value}`}
                  className="flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm font-normal hover:bg-muted has-[[data-state=checked]]:border-destructive/50 has-[[data-state=checked]]:bg-destructive/5"
                >
                  <RadioGroupItem id={`imp-${c.value}`} value={c.value} />
                  {c.label}
                </Label>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label htmlFor="imp-justification">Justificativa</Label>
            <Textarea
              id="imp-justification"
              rows={3}
              maxLength={JUSTIFICATION_MAX}
              placeholder="Ex: Aguardando o João liberar o acesso à API de pagamentos."
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {length < JUSTIFICATION_MIN
                ? `Escreva pelo menos ${JUSTIFICATION_MIN} caracteres (faltam ${JUSTIFICATION_MIN - length}).`
                : `${length}/${JUSTIFICATION_MAX}`}
            </p>
          </div>

          {members.length > 0 && (
            <div className="space-y-3 rounded-md border p-3">
              <Label htmlFor="imp-with-demand" className="flex cursor-pointer items-center gap-2 font-medium">
                <Checkbox id="imp-with-demand" checked={withDemand} onCheckedChange={(v) => setWithDemand(v === true)} />
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                Criar demanda para resolver
              </Label>
              {withDemand && (
                <DemandFields
                  members={members}
                  assigneeId={assigneeId}
                  onAssignee={setAssigneeId}
                  title={demandTitle}
                  onTitle={setDemandTitle}
                />
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!valid || loading}
            onClick={() =>
              onConfirm(category, justification.trim(), withDemand ? { assigneeId, title: demandTitle.trim() } : null)
            }
          >
            {loading ? "Salvando..." : "Marcar como impedida"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Janela "Resolver impedimento". Mostra o motivo, pede uma nota opcional e devolve a tarefa
 * para a coluna escolhida (padrão: de onde saiu). Indo para Concluído, pede os minutos.
 */
export function ResolveImpedimentDialog({
  open,
  taskTitle,
  impediment,
  toStatus,
  statusNames = statusLabels,
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskTitle: string;
  impediment: Impediment | null;
  /** Coluna de destino escolhida (ex.: arrastou para Testando). Sem ela, volta para onde estava. */
  toStatus?: string | null;
  /** Nomes das colunas (o Diário chama Concluído de "Feito"). */
  statusNames?: Record<string, string>;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: { note: string; actualMinutes?: number }) => void;
}) {
  const [note, setNote] = useState("");
  const [minutes, setMinutes] = useState("");

  useEffect(() => {
    if (open) {
      setNote("");
      setMinutes("");
    }
  }, [open]);

  const target = toStatus ?? impediment?.previous_status ?? "backlog";
  const needsMinutes = target === "done";
  const parsedMinutes = parseMinutesInput(minutes);
  const valid = !needsMinutes || (parsedMinutes != null && parsedMinutes > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" /> Resolver impedimento
          </DialogTitle>
          <DialogDescription>
            "{taskTitle}" volta para <strong>{statusNames[target] ?? target}</strong>.
          </DialogDescription>
        </DialogHeader>

        {impediment && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <div className="text-xs font-medium text-destructive">
              {impedimentCategoryLabel(impediment.category)} · {blockedForLabel(impediment.created_at)}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{impediment.justification}</p>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="imp-note">Como foi resolvido? (opcional)</Label>
            <Textarea
              id="imp-note"
              rows={2}
              maxLength={JUSTIFICATION_MAX}
              placeholder="Ex: O João liberou o acesso hoje de manhã."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {needsMinutes && (
            <div className="space-y-2">
              <Label htmlFor="imp-minutes">Minutos gastos</Label>
              <MinutesInput id="imp-minutes" value={minutes} onChange={setMinutes} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button
            disabled={!valid || loading}
            onClick={() => onConfirm({ note, actualMinutes: needsMinutes ? parsedMinutes ?? undefined : undefined })}
          >
            {loading ? "Salvando..." : "Resolver"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Janela "Criar demanda" para um impedimento que já está aberto. */
export function CreateDemandDialog({
  open,
  taskTitle,
  members,
  loading,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  taskTitle: string;
  members: DemandMember[];
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (demand: DemandDraft) => void;
}) {
  const [assigneeId, setAssigneeId] = useState("");
  const [title, setTitle] = useState("");

  useEffect(() => {
    if (open) {
      setAssigneeId("");
      setTitle(defaultDemandTitle(taskTitle));
    }
  }, [open, taskTitle]);

  const valid = !!assigneeId && title.trim().length >= 3;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" /> Criar demanda
          </DialogTitle>
          <DialogDescription>Uma tarefa para alguém resolver o que impede "{taskTitle}".</DialogDescription>
        </DialogHeader>
        {members.length ? (
          <DemandFields members={members} assigneeId={assigneeId} onAssignee={setAssigneeId} title={title} onTitle={setTitle} />
        ) : (
          <p className="text-sm text-muted-foreground">Este projeto não tem membros para receber a demanda.</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button disabled={!valid || loading} onClick={() => onConfirm({ assigneeId, title: title.trim() })}>
            {loading ? "Criando..." : "Criar demanda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
