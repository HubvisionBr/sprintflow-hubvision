import { useMemo, useState, type ReactNode } from "react";
import { Check, FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel } from "@/hooks/useProfiles";
import { LOAD_TEXT_CLASS, type LoadTone } from "@/lib/planning";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { formatMinutes, parseMinutesInput } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

export type LoadInfo = { minutes: number; available: number; tone: LoadTone };

const hours = (m: number) => (m ? formatMinutes(m) : "0h");

/**
 * Escolher o responsável: qualquer pessoa ativa, com a carga da semana ao lado do nome.
 * Com um projeto só em jogo, quem é do projeto aparece primeiro.
 */
export function PersonPicker({
  data,
  projectId,
  value,
  loadOf,
  onPick,
  children,
  align = "start",
}: {
  data: PlanningData;
  /** Projeto das atividades (null quando são de projetos diferentes ou sem projeto). */
  projectId: string | null;
  /** Responsável atual (undefined quando há vários). */
  value?: string | null;
  loadOf: (userId: string) => LoadInfo;
  onPick: (userId: string | null) => void;
  children: ReactNode;
  align?: "start" | "end" | "center";
}) {
  const [open, setOpen] = useState(false);
  const { members, others } = useMemo(() => {
    const inProject = projectId ? data.membersByProject.get(projectId) ?? new Set<string>() : new Set<string>();
    const people = [...data.profileIndex.values()]
      .filter((p) => (p as { is_active?: boolean }).is_active !== false)
      .sort((a, b) => profileLabel(a).localeCompare(profileLabel(b), "pt-BR"));
    return { members: people.filter((p) => inProject.has(p.id)), others: people.filter((p) => !inProject.has(p.id)) };
  }, [projectId, data.membersByProject, data.profileIndex]);

  const pick = (id: string | null) => {
    setOpen(false);
    onPick(id);
  };

  const item = (p: (typeof members)[number]) => {
    const l = loadOf(p.id);
    return (
      <CommandItem key={p.id} value={`${profileLabel(p)} ${p.email ?? ""} ${p.id}`} onSelect={() => pick(p.id)} className="gap-2">
        <UserAvatar profile={p} className="h-6 w-6 text-[10px]" />
        <span className="min-w-0 flex-1 truncate">{profileLabel(p)}</span>
        <span className={cn("shrink-0 text-[11px] tabular-nums", LOAD_TEXT_CLASS[l.tone])} title="Carga nesta semana">
          {hours(l.minutes)}/{hours(l.available)}
        </span>
        <Check className={cn("h-4 w-4 shrink-0", value === p.id ? "opacity-100" : "opacity-0")} />
      </CommandItem>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-72 p-0">
        <Command>
          <CommandInput placeholder="Buscar pessoa" />
          <CommandList className="max-h-72">
            <CommandEmpty>Ninguém com esse nome.</CommandEmpty>
            {members.length > 0 && <CommandGroup heading="Do projeto">{members.map(item)}</CommandGroup>}
            {others.length > 0 && (
              <CommandGroup heading={projectId ? "Outras pessoas · entram no projeto ao finalizar" : "Pessoas"}>{others.map(item)}</CommandGroup>
            )}
            <CommandSeparator />
            <CommandGroup>
              <CommandItem value="sem responsavel a definir" onSelect={() => pick(null)} className="text-muted-foreground">
                Deixar a definir
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Escolher o projeto (só os que dá para planejar). */
export function ProjectPickerMenu({
  data,
  value,
  onPick,
  children,
  align = "start",
}: {
  data: PlanningData;
  value?: string | null;
  onPick: (projectId: string | null) => void;
  children: ReactNode;
  align?: "start" | "end" | "center";
}) {
  const [open, setOpen] = useState(false);
  const pick = (id: string | null) => {
    setOpen(false);
    onPick(id);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Buscar projeto" />
          <CommandList className="max-h-72">
            <CommandEmpty>Nenhum projeto com esse nome.</CommandEmpty>
            <CommandGroup>
              {data.plannableProjects.map((p) => (
                <CommandItem key={p.id} value={`${p.name} ${p.id}`} onSelect={() => pick(p.id)} className="gap-2">
                  <FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <Check className={cn("h-4 w-4 shrink-0", value === p.id ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              <CommandItem value="sem projeto a definir" onSelect={() => pick(null)} className="text-muted-foreground">
                Deixar a definir
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const HOUR_SHORTCUTS = [30, 60, 120, 240, 480];

/** Tempo estimado: atalhos em horas ou digitado (90, 1h30, 4h). */
export function TimePicker({
  value,
  onPick,
  children,
  align = "start",
}: {
  value?: number | null;
  onPick: (minutes: number | null) => void;
  children: ReactNode;
  align?: "start" | "end" | "center";
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const parsed = parseMinutesInput(text);
  const save = (m: number | null) => {
    setOpen(false);
    onPick(m);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setText(value != null ? String(value) : "");
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-72 space-y-3">
        <div>
          <p className="text-sm font-semibold">Tempo estimado</p>
          <p className="text-xs text-muted-foreground">Escolha um atalho ou digite: 90 (minutos), 1h30 ou 4h.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {HOUR_SHORTCUTS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => save(m)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors hover:border-primary/50 hover:bg-muted",
                value === m && "border-primary bg-primary/10 text-primary"
              )}
            >
              {formatMinutes(m)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Input
            inputMode="numeric"
            autoComplete="off"
            placeholder="Ex: 90 ou 4h"
            value={text}
            aria-invalid={text.trim() !== "" && parsed == null}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && parsed != null) save(parsed);
            }}
            className="h-9 flex-1"
            aria-label="Tempo estimado"
          />
          <span className="w-20 shrink-0 text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {parsed != null && parsed > 0 ? `= ${formatMinutes(parsed)}` : text.trim() ? "não entendi" : "minutos"}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <Button size="sm" variant="ghost" onClick={() => save(null)} disabled={value === null}>
            Sem tempo
          </Button>
          <Button size="sm" onClick={() => parsed != null && save(parsed)} disabled={parsed == null}>
            Salvar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Prioridade (Baixa, Média, Alta, Crítica). */
export function PriorityPicker({
  value,
  onPick,
  children,
  align = "start",
}: {
  value?: string;
  onPick: (priority: string) => void;
  children: ReactNode;
  align?: "start" | "end" | "center";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-44 p-1">
        {Object.entries(priorityLabels).map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              setOpen(false);
              onPick(v);
            }}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
          >
            <span className={cn("rounded-full px-2 py-0.5 text-xs", priorityColors[v])}>{l}</span>
            <Check className={cn("ml-auto h-4 w-4", value === v ? "opacity-100" : "opacity-0")} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
