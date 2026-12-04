import { CheckCheck, ChevronDown, Clock, Flag, FolderKanban, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlanningDraft } from "@/lib/planning";
import { formatMinutes } from "@/lib/work-time";
import type { DraftChange } from "@/lib/review-desk";
import { PersonPicker, PriorityPicker, ProjectPickerMenu, TimePicker, type LoadInfo } from "@/components/planning/desk-pickers";
import type { PlanningData } from "@/components/planning/planning-context";

/** Barra que aparece embaixo da tela com atividades selecionadas: muda todas de uma vez. */
export function BulkBar({
  data,
  selected,
  loadOf,
  busy,
  onChange,
  onDelete,
  onClear,
}: {
  data: PlanningData;
  selected: PlanningDraft[];
  loadOf: (userId: string) => LoadInfo;
  busy: boolean;
  onChange: (change: DraftChange) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const minutes = selected.reduce((s, d) => s + (d.estimated_minutes ?? 0), 0);
  const projects = new Set(selected.map((d) => d.project_id));
  const oneProject = projects.size === 1 ? [...projects][0] : null;
  const assignees = new Set(selected.map((d) => d.assignee_id));
  const pendingAi = selected.filter((d) => d.source === "ai" && d.review_status === "pending").length;
  const allFixed = selected.every((d) => d.kind !== "new");

  return (
    <div
      role="toolbar"
      aria-label="Ações nas atividades selecionadas"
      className="no-print fixed inset-x-3 bottom-3 z-30 flex flex-col gap-1.5 rounded-xl border bg-card p-2 shadow-xl animate-in fade-in slide-in-from-bottom-2 sm:inset-x-0 sm:bottom-4 sm:mx-auto sm:w-fit sm:max-w-[calc(100%-1.5rem)] sm:flex-row sm:items-center"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="whitespace-nowrap px-2 text-sm">
          <strong className="tabular-nums">{selected.length}</strong> {selected.length === 1 ? "selecionada" : "selecionadas"}
          {minutes > 0 && <span className="text-muted-foreground"> · {formatMinutes(minutes)}</span>}
        </span>
        <Button size="icon" variant="ghost" className="h-8 w-8 sm:hidden" onClick={onClear} aria-label="Limpar a seleção">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <span className="hidden h-6 w-px bg-border sm:block" aria-hidden />
      {/* Em tela menor os botões ficam numa faixa só, que desliza para o lado. */}
      <div className="-mx-0.5 flex items-center gap-1.5 overflow-x-auto [&>*]:shrink-0 px-0.5 pb-0.5 xl:overflow-visible xl:pb-0">
        <PersonPicker
          data={data}
          projectId={oneProject}
          value={assignees.size === 1 ? [...assignees][0] : undefined}
          loadOf={loadOf}
          onPick={(id) => onChange({ assignee_id: id })}
          align="center"
        >
          <Button size="sm" variant="outline" disabled={busy}>
            <UserRound className="mr-1.5 h-4 w-4" /> Responsável <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-60" />
          </Button>
        </PersonPicker>

        <ProjectPickerMenu data={data} value={oneProject} onPick={(id) => onChange({ project_id: id })} align="center">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || allFixed}
            title={allFixed ? "Tarefas que já existem não mudam de projeto" : undefined}
          >
            <FolderKanban className="mr-1.5 h-4 w-4" /> Projeto <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-60" />
          </Button>
        </ProjectPickerMenu>

        <TimePicker onPick={(m) => onChange({ estimated_minutes: m })} align="center">
          <Button size="sm" variant="outline" disabled={busy}>
            <Clock className="mr-1.5 h-4 w-4" /> Tempo <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-60" />
          </Button>
        </TimePicker>

        <PriorityPicker onPick={(p) => onChange({ priority: p })} align="center">
          <Button size="sm" variant="outline" disabled={busy}>
            <Flag className="mr-1.5 h-4 w-4" /> Prioridade <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-60" />
          </Button>
        </PriorityPicker>

        {pendingAi > 0 && (
          <Button size="sm" onClick={() => onChange({ confirm: true })} disabled={busy}>
            <CheckCheck className="mr-1.5 h-4 w-4" /> Confirmar {pendingAi}
          </Button>
        )}

        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onDelete} disabled={busy}>
          <Trash2 className="mr-1.5 h-4 w-4" /> Excluir
        </Button>

        <Button size="icon" variant="ghost" className="hidden h-8 w-8 shrink-0 sm:inline-flex" onClick={onClear} aria-label="Limpar a seleção" title="Limpar a seleção (Esc)">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
