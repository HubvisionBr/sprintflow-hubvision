import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import {
  AlignLeft,
  Check,
  ChevronsUpDown,
  CircleDot,
  Clock3,
  FileText,
  Flag,
  Image as ImageIcon,
  Link2,
  Lock,
  Mountain,
  Tag,
  User,
  X,
  Bug,
} from "lucide-react";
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
import { taskDraftSchema, firstZodMessage, validateAttachment } from "@/lib/validation";
import { toast } from "sonner";
import { useProfileMap } from "@/hooks/useProfiles";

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
  estimated_minutes: string;
  assignee_id: string;
  task_type: string;
  /** "task" = tarefa; "bug" = correção de erro. */
  kind: string;
  depends_on_task_id: string | null;
}

const DEFAULT_DRAFT: NewTaskDraft = {
  title: "",
  description: "",
  status: "backlog",
  priority: "medium",
  difficulty_level: "medium",
  estimated_minutes: "",
  assignee_id: "none",
  task_type: "none",
  kind: "task",
  depends_on_task_id: null,
};

const DESC_MAX = 2000;
const TITLE_MAX = 160;

/** Estilos compartilhados de campo — borda refinada, hover suave e focus com glow. */
const fieldClass =
  "h-10 rounded-lg border-border/70 bg-background shadow-none transition-opacity duration-200 ease-out " +
  "placeholder:text-muted-foreground/50 hover:border-border " +
  "focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:border-primary focus-visible:ring-offset-0";

const triggerClass =
  "h-10 rounded-lg border-border/70 bg-background shadow-none transition-opacity duration-200 ease-out " +
  "hover:border-border focus:ring-2 focus:ring-primary/25 focus:border-primary focus:ring-offset-0";

function FieldLabel({
  icon: Icon,
  children,
  htmlFor,
  required,
  className,
}: {
  icon: React.ElementType;
  children: ReactNode;
  htmlFor?: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <Label
      htmlFor={htmlFor}
      className={cn(
        "flex items-center gap-1.5 text-[13px] font-medium text-foreground",
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={2} />
      <span>{children}</span>
      {required && <span className="text-primary">*</span>}
    </Label>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm font-semibold text-foreground">
      {children}
    </p>
  );
}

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
  onSubmit: (draft: NewTaskDraft, imageFile: File | null) => void;
  submitting?: boolean;
  profiles: { id: string; email: string | null }[];
  /** Tarefas do mesmo projeto que podem ser usadas como dependência. */
  dependencyOptions?: DependencyOption[];
}) {
  const profileMap = useProfileMap();
  const [draft, setDraft] = useState<NewTaskDraft>({ ...DEFAULT_DRAFT });
  const [depOpen, setDepOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDraft({ ...DEFAULT_DRAFT });
      setImageFile(null);
    }
  }, [open]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = validateAttachment(file, true);
    if (problem) {
      toast.error(problem);
      return;
    }
    setImageFile(file);
  };

  const selectedDep = useMemo(
    () => dependencyOptions.find((d) => d.id === draft.depends_on_task_id) ?? null,
    [dependencyOptions, draft.depends_on_task_id]
  );

  const titleTrimmed = draft.title.trim();
  const validation = taskDraftSchema.safeParse({
    title: draft.title,
    description: draft.description,
    estimated_minutes: draft.estimated_minutes,
  });
  const validationError = validation.success ? null : firstZodMessage(validation.error);
  const canSubmit = validation.success && !submitting;

  const handleSubmit = () => {
    if (!validation.success) {
      toast.error(firstZodMessage(validation.error));
      return;
    }
    onSubmit({ ...draft, title: titleTrimmed, description: draft.description.trim() }, imageFile);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[620px] max-h-[90vh] p-0 flex flex-col gap-0 rounded-xl border-border/70 overflow-hidden">
        <DialogHeader className="px-6 py-5 border-b border-border">
          <DialogTitle className="text-xl font-semibold tracking-tight">
            Nova tarefa
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Grupo 1 — Informações principais */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <FieldLabel icon={FileText} htmlFor="task-title" required>
                Título
              </FieldLabel>
              <Input
                id="task-title"
                autoFocus
                maxLength={TITLE_MAX}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value.slice(0, TITLE_MAX) })}
                placeholder="Ex: Implementar login com Google"
                aria-required="true"
                aria-invalid={!!validationError && draft.title.length > 0}
                className={fieldClass}
              />
              {validationError && draft.title.length > 0 && (
                <p className="text-sm text-destructive">{validationError}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <FieldLabel icon={AlignLeft} htmlFor="task-desc">
                Descrição
              </FieldLabel>
              <Textarea
                id="task-desc"
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value.slice(0, DESC_MAX) })
                }
                rows={5}
                placeholder="Contexto, critérios de aceitação, links úteis..."
                className={cn(
                  "min-h-[112px] rounded-lg border-border/70 bg-background shadow-none leading-relaxed",
                  "transition-opacity duration-200 ease-out placeholder:text-muted-foreground/50 hover:border-border",
                  "focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:border-primary focus-visible:ring-offset-0"
                )}
              />
              <p className="text-xs tabular-nums text-muted-foreground text-right">
                {draft.description.length}/{DESC_MAX}
              </p>
            </div>

            <div className="space-y-1.5">
              <FieldLabel icon={ImageIcon}>Imagem</FieldLabel>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageChange}
              />
              {imagePreviewUrl ? (
                <div className="relative w-32">
                  <img
                    src={imagePreviewUrl}
                    alt="Pré-visualização"
                    className="aspect-video w-full rounded-lg border border-border/70 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageFile(null)}
                    aria-label="Remover imagem"
                    className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-sm"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5 rounded-lg text-xs"
                  onClick={() => imageInputRef.current?.click()}
                >
                  <ImageIcon className="h-3.5 w-3.5" /> Anexar imagem
                </Button>
              )}
            </div>
          </div>

          {/* Grupo 2 — Configurações */}
          <section className="space-y-4 border-t border-border pt-6">
            <SectionTitle>Configurações</SectionTitle>

            <div className="grid grid-cols-1 gap-4">

              <div className="space-y-1.5">
                <FieldLabel icon={User}>Responsável</FieldLabel>
                <Select
                  value={draft.assignee_id}
                  onValueChange={(v) => setDraft({ ...draft, assignee_id: v })}
                >
                  <SelectTrigger className={triggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não atribuído</SelectItem>
                    {profiles.map((p) => (
                      <SelectItem key={p?.id} value={p?.id}>
                        {profileMap.get(p?.id) ?? p?.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>


            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <FieldLabel icon={Flag}>Prioridade</FieldLabel>
                <Select
                  value={draft.priority}
                  onValueChange={(v) => setDraft({ ...draft, priority: v })}
                >
                  <SelectTrigger className={triggerClass}>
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
                <FieldLabel icon={Mountain}>Dificuldade</FieldLabel>
                <Select
                  value={draft.difficulty_level}
                  onValueChange={(v) => setDraft({ ...draft, difficulty_level: v })}
                >
                  <SelectTrigger className={triggerClass}>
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

            <div className="space-y-1.5">
              <FieldLabel icon={Tag}>Tarefa ou bug</FieldLabel>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tarefa ou bug">
                {(
                  [
                    ["task", "Tarefa", null],
                    ["bug", "Bug", Bug],
                  ] as const
                ).map(([value, label, icon]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={draft.kind === value}
                    onClick={() => setDraft({ ...draft, kind: value })}
                    className={cn(
                      "flex h-10 items-center justify-center gap-1.5 rounded-md border text-sm font-medium transition-colors",
                      draft.kind === value
                        ? value === "bug"
                          ? "border-destructive/50 bg-destructive/10 text-destructive"
                          : "border-primary bg-primary/10 text-primary"
                        : "bg-card text-muted-foreground hover:border-primary/50"
                    )}
                  >
                    {icon && (() => { const Icon = icon; return <Icon className="h-4 w-4" aria-hidden />; })()}
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <FieldLabel icon={Tag}>Área</FieldLabel>
              <div className="flex items-center gap-2">
                <Select
                  value={draft.task_type}
                  onValueChange={(v) => setDraft({ ...draft, task_type: v })}
                >
                  <SelectTrigger className={cn(triggerClass, "flex-1")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem área</SelectItem>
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
          </section>

          {/* Grupo 3 — Fluxo */}
          <section className="space-y-4 border-t border-border pt-6">
            <SectionTitle>Fluxo</SectionTitle>

            <div className="space-y-1.5">
              <FieldLabel icon={CircleDot}>Status inicial</FieldLabel>
              <p className="text-sm text-muted-foreground">
                A tarefa começa na coluna “A fazer”.
              </p>
            </div>

            <div className="space-y-1.5">
              <FieldLabel icon={Link2}>
                Depende de <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <div className="flex items-center gap-2">
                <Popover open={depOpen} onOpenChange={setDepOpen} modal>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={depOpen}
                      className={cn(triggerClass, "flex-1 justify-between font-normal min-w-0")}
                    >
                      <span
                        className={cn(
                          "truncate",
                          !selectedDep && "text-muted-foreground"
                        )}
                      >
                        {selectedDep ? selectedDep.title : "Nenhuma dependência"}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[min(28rem,calc(100vw-3rem))] p-0 bg-popover z-[60] rounded-lg border-border/70"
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
                                  depends_on_task_id:
                                    d.depends_on_task_id === opt.id ? null : opt.id,
                                }));
                                setDepOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4 shrink-0 text-primary",
                                  draft.depends_on_task_id === opt.id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <span className="truncate flex-1 min-w-0">{opt.title}</span>
                              <span
                                className={cn(
                                  "ml-2 shrink-0 rounded-full px-2 py-0.5 text-xs",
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
                    className="h-10 w-10 shrink-0 rounded-lg text-muted-foreground hover:text-foreground"
                    onClick={() => setDraft({ ...draft, depends_on_task_id: null })}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
              {selectedDep && selectedDep.status !== "done" && (
                <p className="flex items-start gap-1.5 text-sm text-warning">
                  <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  Esta tarefa ficará bloqueada até "{selectedDep.title}" ser concluída.
                </p>
              )}
            </div>
          </section>
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border flex-row justify-end gap-2 sm:gap-2">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-10 rounded-lg text-muted-foreground hover:text-foreground transition-colors duration-200"
          >
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="h-10 gap-1.5 rounded-lg"
          >
            <Check className="h-4 w-4" />
            {submitting ? "Salvando..." : "Criar tarefa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
