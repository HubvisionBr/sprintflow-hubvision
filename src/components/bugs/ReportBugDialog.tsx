import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bug, Check, CheckCircle2, ChevronsUpDown, CircleDashed } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MinutesInput } from "@/components/MinutesInput";
import { useAuth } from "@/contexts/AuthContext";
import { useBugProjects } from "@/hooks/useBugProjects";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { reportBug, reportedMessage } from "@/lib/bugs";
import { notifyError } from "@/lib/errors";
import { priorityLabels, taskTypes } from "@/lib/task-constants";
import { parseMinutesInput } from "@/lib/work-time";
import { cn } from "@/lib/utils";

const NONE = "none";

/** "Para corrigir" vem primeiro (e marcado): é o caso mais comum ao achar um erro. */
const situations = [
  { fixed: false, label: "Para corrigir", hint: "Entra em A fazer", Icon: CircleDashed },
  { fixed: true, label: "Já corrigi", hint: "Entra como concluído", Icon: CheckCircle2 },
] as const;

/**
 * Registrar bug: escolhe o projeto (só os ativos) onde o erro aconteceu, descreve e diz se já
 * corrigiu. Não pede sprint: o banco põe na sprint da semana, na sprint em andamento do projeto
 * ou no backlog.
 */
export function ReportBugDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultProjectId?: string | null;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const projects = useBugProjects();
  const { data: profiles = [] } = useProfiles();
  const people = useMemo(
    () => profiles.filter((p) => p.is_active !== false).sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR")),
    [profiles]
  );

  const [projectId, setProjectId] = useState("");
  const [projectOpen, setProjectOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fixed, setFixed] = useState(false);
  const [spent, setSpent] = useState("");
  const [assigneeId, setAssigneeId] = useState(NONE);
  const [priority, setPriority] = useState("medium");
  const [taskType, setTaskType] = useState(NONE);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId && projects.some((p) => p.id === defaultProjectId) ? defaultProjectId : "");
    setTitle("");
    setDescription("");
    setFixed(false);
    setSpent("");
    setAssigneeId(NONE);
    setPriority("medium");
    setTaskType(NONE);
    // projects fica de fora de propósito: não limpar o formulário quando a lista carrega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultProjectId]);

  const selectedProject = projects.find((p) => p.id === projectId);
  const minutes = spent.trim() ? parseMinutesInput(spent) : null;
  const spentInvalid = fixed && (minutes == null || minutes <= 0);
  const canSave = !!projectId && title.trim().length >= 3 && !spentInvalid;

  const save = useMutation({
    mutationFn: () =>
      reportBug({
        projectId,
        title,
        description,
        fixed,
        actualMinutes: minutes,
        assigneeId: assigneeId === NONE ? null : assigneeId,
        priority,
        taskType: taskType === NONE ? null : taskType,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["team-week"] });
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      toast.success(reportedMessage(r, fixed));
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const chooseSituation = (value: boolean) => {
    setFixed(value);
    // Quem já corrigiu normalmente é quem está registrando.
    if (value && assigneeId === NONE) setAssigneeId(user?.id ?? NONE);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
        <DialogHeader className="border-b px-6 pb-4 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-destructive/10 text-destructive">
              <Bug className="h-4 w-4" aria-hidden />
            </span>
            Registrar bug
          </DialogTitle>
          <DialogDescription>Fica no projeto onde o erro aconteceu. A sprint é escolhida sozinha.</DialogDescription>
        </DialogHeader>

        <form
          id="report-bug-form"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave && !save.isPending) save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="bug-project">
              Projeto <span className="text-destructive">*</span>
            </Label>
            <Popover open={projectOpen} onOpenChange={setProjectOpen} modal>
              <PopoverTrigger asChild>
                <Button
                  id="bug-project"
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={projectOpen}
                  className="h-10 w-full justify-between px-3 font-normal"
                >
                  <span className={cn("truncate", !selectedProject && "text-muted-foreground")}>
                    {selectedProject?.name ??
                      (projects.length ? "Em qual projeto foi o erro?" : "Nenhum projeto ativo para você")}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="z-[60] w-[--radix-popover-trigger-width] p-0"
                align="start"
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
              >
                <Command>
                  <CommandInput placeholder="Buscar projeto..." />
                  <CommandList className="max-h-[280px] overflow-y-auto overscroll-contain">
                    <CommandEmpty>Nenhum projeto ativo encontrado.</CommandEmpty>
                    <CommandGroup>
                      {projects.map((p) => (
                        <CommandItem
                          key={p.id}
                          value={`${p.name} ${p.id}`}
                          onSelect={() => {
                            setProjectId(p.id);
                            setProjectOpen(false);
                          }}
                        >
                          <Check className={cn("mr-2 h-4 w-4 shrink-0 text-primary", projectId === p.id ? "opacity-100" : "opacity-0")} />
                          <span className="truncate">{p.name}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <p className="text-xs text-muted-foreground">Só aparecem os projetos ativos.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bug-title">
              Qual foi o erro? <span className="text-destructive">*</span>
            </Label>
            <Input
              id="bug-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Relatório de horas não abre no celular"
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Situação</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Situação">
              {situations.map(({ fixed: value, label, hint, Icon }) => {
                const on = fixed === value;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => chooseSituation(value)}
                    className={cn(
                      "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "border-primary bg-primary/10" : "bg-card hover:border-primary/50"
                    )}
                  >
                    <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
                    <span>
                      <span className="block text-sm font-medium">{label}</span>
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bug-description">{fixed ? "O que foi corrigido" : "Detalhes"}</Label>
            <Textarea
              id="bug-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={fixed ? "Causa e o que mudou para resolver" : "Como acontece, em que tela, passos para repetir..."}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{fixed ? "Quem corrigiu" : "Quem vai corrigir"}</Label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!fixed && <SelectItem value={NONE}>A definir</SelectItem>}
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {profileLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {fixed && (
              <div className="space-y-1.5">
                <Label htmlFor="bug-spent">
                  Tempo gasto <span className="text-destructive">*</span>
                </Label>
                <MinutesInput id="bug-spent" value={spent} onChange={setSpent} placeholder="Ex: 45 ou 1h30" />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Gravidade</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(priorityLabels).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Área</Label>
              <Select value={taskType} onValueChange={setTaskType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Não sei / várias</SelectItem>
                  {taskTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </form>

        {/* Rodapé fixo: os botões ficam sempre à vista, mesmo com a janela rolando. */}
        <div className="flex flex-col-reverse gap-2 border-t bg-background px-6 py-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="report-bug-form" disabled={!canSave || save.isPending}>
            {save.isPending ? "Registrando..." : "Registrar bug"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
