import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, Lock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  priorityLabels,
  difficultyLabels,
  statusLabels,
  statusBadgeColors,
  taskTypes,
  TypeBadge,
} from "@/lib/task-constants";
import { taskDraftSchema, firstZodMessage } from "@/lib/validation";
import { toast } from "sonner";

export interface DependencyOption {
  id: string;
  title: string;
  status: string;
}

export interface NewTaskDraft {
  title: string;
  description: string;
  status: string;
  priority: string;
  difficulty_level: string;
  estimated_hours: string;
  assignee_id: string;
  task_type: string;
  depends_on_task_id: string | null;
}

const DEFAULT_DRAFT: NewTaskDraft = {
  title: "",
  description: "",
  status: "backlog",
  priority: "medium",
  difficulty_level: "medium",
  estimated_hours: "",
  assignee_id: "none",
  task_type: "none",
  depends_on_task_id: null,
};

const DESC_MAX = 2000;
const TITLE_MAX = 160;


export function TaskCreateModal({
  open,
  onOpenChange,
  onSubmit,
  submitting,
  profiles,
  dependencyOptions = [],
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (draft: NewTaskDraft) => void;
  submitting?: boolean;
  profiles: { id: string; email: string | null }[];
  /** Tarefas do mesmo projeto que podem ser usadas como dependência. */
  dependencyOptions?: DependencyOption[];
}) {
  const [draft, setDraft] = useState<NewTaskDraft>({ ...DEFAULT_DRAFT });
  const [depOpen, setDepOpen] = useState(false);

  useEffect(() => {
    if (open) setDraft({ ...DEFAULT_DRAFT });
  }, [open]);

  const selectedDep = useMemo(
    () => dependencyOptions.find((d) => d.id === draft.depends_on_task_id) ?? null,
    [dependencyOptions, draft.depends_on_task_id]
  );


  const titleTrimmed = draft.title.trim();
  const validation = taskDraftSchema.safeParse({
    title: draft.title,
    description: draft.description,
    estimated_hours: draft.estimated_hours,
  });
  const validationError = validation.success ? null : firstZodMessage(validation.error);
  const canSubmit = validation.success && !submitting;

  const handleSubmit = () => {
    if (!validation.success) {
      toast.error(firstZodMessage(validation.error));
      return;
    }
    onSubmit({ ...draft, title: titleTrimmed, description: draft.description.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[620px] max-h-[90vh] p-0 flex flex-col gap-0">
        <DialogHeader className="p-5 pb-3 border-b">
          <DialogTitle>Nova Tarefa</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-title">
              Título <span className="text-destructive">*</span>
            </Label>
            <Input
              id="task-title"
              autoFocus
              maxLength={TITLE_MAX}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value.slice(0, TITLE_MAX) })}
              placeholder="Ex: Implementar login com Google"
              aria-required="true"
              aria-invalid={!!validationError && draft.title.length > 0}
            />
            {validationError && draft.title.length > 0 && (
              <p className="text-[11px] text-destructive">{validationError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-desc">Descrição</Label>
            <Textarea
              id="task-desc"
              value={draft.description}
              onChange={(e) =>
                setDraft({ ...draft, description: e.target.value.slice(0, DESC_MAX) })
              }
              rows={5}
              placeholder="Contexto, critérios de aceitação, links úteis..."
              className="min-h-[110px]"
            />
            <p className="text-[10px] text-muted-foreground text-right">
              {draft.description.length}/{DESC_MAX}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Responsável</Label>
              <Select
                value={draft.assignee_id}
                onValueChange={(v) => setDraft({ ...draft, assignee_id: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não atribuído</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tempo estimado (h)</Label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={draft.estimated_hours}
                onChange={(e) => setDraft({ ...draft, estimated_hours: e.target.value })}
                placeholder="Ex: 2.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Prioridade</Label>
              <Select
                value={draft.priority}
                onValueChange={(v) => setDraft({ ...draft, priority: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(priorityLabels).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Dificuldade</Label>
              <Select
                value={draft.difficulty_level}
                onValueChange={(v) => setDraft({ ...draft, difficulty_level: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(difficultyLabels).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <div className="flex items-center gap-2">
                <Select
                  value={draft.task_type}
                  onValueChange={(v) => setDraft({ ...draft, task_type: v })}
                >
                  <SelectTrigger className="flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem tipo</SelectItem>
                    {taskTypes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {draft.task_type !== "none" && <TypeBadge type={draft.task_type} />}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground">Status inicial</Label>
              <p className="flex h-10 items-center text-xs text-muted-foreground">
                Esta tarefa iniciará na coluna "A Fazer".
              </p>
            </div>
          </div>


          <div className="space-y-1.5">
            <Label>Depende de (opcional)</Label>
            <div className="flex items-center gap-2">
              <Popover open={depOpen} onOpenChange={setDepOpen} modal>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={depOpen}
                    className="flex-1 justify-between font-normal min-w-0"
                  >
                    <span className="truncate">
                      {selectedDep ? selectedDep.title : "Nenhuma dependência"}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[min(28rem,calc(100vw-3rem))] p-0 bg-popover z-[60]"
                  align="start"
                  onWheel={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                >
                  <Command>
                    <CommandInput placeholder="Buscar tarefa do projeto..." />
                    <CommandList className="max-h-[280px] overflow-y-auto overscroll-contain">
                      <CommandEmpty>Nenhuma tarefa encontrada.</CommandEmpty>
                      <CommandGroup>

                        {dependencyOptions.map((opt) => (
                          <CommandItem
                            key={opt.id}
                            value={`${opt.title} ${opt.id}`}
                            onSelect={() => {
                              setDraft((d) => ({
                                ...d,
                                depends_on_task_id: d.depends_on_task_id === opt.id ? null : opt.id,
                              }));
                              setDepOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4 shrink-0",
                                draft.depends_on_task_id === opt.id ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <span className="truncate flex-1 min-w-0">{opt.title}</span>
                            <span
                              className={cn(
                                "ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px]",
                                statusBadgeColors[opt.status]
                              )}
                            >
                              {statusLabels[opt.status] ?? opt.status}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {selectedDep && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Limpar dependência"
                  onClick={() => setDraft({ ...draft, depends_on_task_id: null })}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {selectedDep && selectedDep.status !== "done" && (
              <p className="flex items-start gap-1.5 text-[11px] text-warning">
                <Lock className="h-3 w-3 mt-0.5 shrink-0" />
                Esta tarefa ficará bloqueada até "{selectedDep.title}" ser concluída.
              </p>
            )}
          </div>
        </div>


        <DialogFooter className="p-5 pt-3 border-t flex-row justify-end gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className={
              !canSubmit
                ? "opacity-50 cursor-not-allowed"
                : "bg-primary hover:bg-primary/90 shadow-sm"
            }
          >
            {submitting ? "Salvando..." : "Criar tarefa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
