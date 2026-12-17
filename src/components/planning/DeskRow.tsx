import { useState } from "react";
import { AlertCircle, Check, ChevronDown, Clock, Copy, FolderKanban, Pencil, Sparkles, Trash2, UserPlus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel } from "@/hooks/useProfiles";
import { DRAFT_KIND_LABEL, draftIssues, joinsProject, type DraftKind, type PlanningDraft } from "@/lib/planning";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import type { DraftChange } from "@/lib/review-desk";
import { similarLabel, type SimilarMatch } from "@/lib/similar";
import { PersonPicker, PriorityPicker, ProjectPickerMenu, TimePicker, type LoadInfo } from "@/components/planning/desk-pickers";
import type { PlanningData } from "@/components/planning/planning-context";

/** use = virar a tarefa do backlog; delete = apagar esta atividade; other = "É outra". */
export type SimilarAction = "use" | "delete" | "other";

const chip =
  "inline-flex max-w-full items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-xs transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const chipMissing = "border-warning/40 bg-warning/10 font-medium text-warning hover:bg-warning/15";

/** Uma atividade na mesa de revisão: seleção, título editável e responsável/tempo/prioridade na própria linha. */
export function DeskRow({
  draft,
  data,
  selected,
  loadOf,
  onSelect,
  onChange,
  onEdit,
  onDelete,
  similar,
  similarBusy,
  onSimilar,
}: {
  draft: PlanningDraft;
  data: PlanningData;
  selected: boolean;
  loadOf: (userId: string) => LoadInfo;
  onSelect: (checked: boolean, shift: boolean) => void;
  onChange: (change: DraftChange) => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Tarefa (ou outra atividade) parecida com esta, se houver. */
  similar?: SimilarMatch | null;
  similarBusy?: boolean;
  onSimilar?: (action: SimilarAction) => void;
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(draft.title);
  const [showEvidence, setShowEvidence] = useState(false);
  const issues = draftIssues(draft, undefined, data.participants).filter((i) => i !== "Sem responsável" && i !== "Sem projeto");
  const joins = joinsProject(draft, data.membersByProject);
  const person = draft.assignee_id ? data.profileIndex.get(draft.assignee_id) : null;
  const project = draft.project_id ? data.projectName.get(draft.project_id) : null;
  const fixed = draft.kind !== "new";
  const pendingAi = draft.source === "ai" && draft.review_status === "pending";

  const saveTitle = () => {
    setEditingTitle(false);
    const t = title.trim();
    if (t.length >= 2 && t !== draft.title) onChange({ title: t });
    else setTitle(draft.title);
  };

  return (
    <div
      className={cn(
        "group flex items-start gap-3 px-3 py-2.5 text-sm transition-colors",
        selected ? "bg-primary/5" : pendingAi ? "bg-primary/[0.025] hover:bg-muted/40" : "hover:bg-muted/40"
      )}
    >
      <Checkbox
        checked={selected}
        onClick={(e) => {
          e.preventDefault();
          onSelect(!selected, e.shiftKey);
        }}
        aria-label={`Selecionar ${draft.title}`}
        className="mt-0.5"
      />

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {editingTitle ? (
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveTitle();
                if (e.key === "Escape") {
                  setTitle(draft.title);
                  setEditingTitle(false);
                }
              }}
              className="h-8 min-w-0 flex-1 text-sm"
              aria-label="Título da atividade"
            />
          ) : (
            <button
              type="button"
              onClick={() => (fixed ? onEdit() : setEditingTitle(true))}
              title={fixed ? "Tarefa que já existe: o título não muda aqui" : "Clique para mudar o título"}
              className="min-w-0 text-left font-medium hover:text-primary"
            >
              {draft.title || "Sem título"}
            </button>
          )}
          {draft.source === "ai" && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[11px] font-medium",
                pendingAi ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"
              )}
            >
              <Sparkles className="h-3 w-3" /> {pendingAi ? "Sugerida pela IA" : "IA · revisada"}
            </span>
          )}
          {draft.kind !== "new" && (
            <span className="rounded-full border border-info/30 bg-info/10 px-1.5 py-0 text-[11px] font-medium text-info">
              {DRAFT_KIND_LABEL[draft.kind as DraftKind]}
            </span>
          )}
          {issues.map((i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-1.5 text-[11px] font-medium text-warning">
              <AlertCircle className="h-3 w-3" /> {i}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <PersonPicker data={data} projectId={draft.project_id} value={draft.assignee_id} loadOf={loadOf} onPick={(id) => onChange({ assignee_id: id })}>
            <button type="button" className={cn(chip, !person && chipMissing)} aria-label="Mudar o responsável">
              {person ? <UserAvatar profile={person} className="h-4 w-4 text-[8px]" /> : <UserRound className="h-3.5 w-3.5" />}
              <span className="truncate">{person ? profileLabel(person) : "Responsável a definir"}</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </button>
          </PersonPicker>

          <TimePicker value={draft.estimated_minutes} onPick={(m) => onChange({ estimated_minutes: m })}>
            <button type="button" className={cn(chip, "tabular-nums", draft.estimated_minutes == null && "text-muted-foreground")} aria-label="Mudar o tempo">
              <Clock className="h-3.5 w-3.5" />
              {draft.estimated_minutes != null ? formatMinutes(draft.estimated_minutes) : "sem tempo"}
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </button>
          </TimePicker>

          <PriorityPicker value={draft.priority} onPick={(p) => onChange({ priority: p })}>
            <button
              type="button"
              className={cn(chip, "border-transparent", priorityColors[draft.priority] ?? priorityColors.medium)}
              aria-label="Mudar a prioridade"
            >
              {priorityLabels[draft.priority] ?? draft.priority}
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </button>
          </PriorityPicker>

          {!project &&
            (fixed ? (
              <span className={cn(chip, chipMissing)}>Projeto a definir</span>
            ) : (
              <ProjectPickerMenu data={data} value={draft.project_id} onPick={(id) => onChange({ project_id: id })}>
                <button type="button" className={cn(chip, chipMissing)} aria-label="Escolher o projeto">
                  <FolderKanban className="h-3.5 w-3.5" /> Projeto a definir
                  <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                </button>
              </ProjectPickerMenu>
            ))}

          {joins && (
            <span className="inline-flex items-center gap-1 rounded-full border border-info/30 bg-info/10 px-1.5 text-[11px] font-medium text-info">
              <UserPlus className="h-3 w-3" /> entra no projeto ao finalizar
            </span>
          )}
        </div>

        {similar && onSimilar && (
          <SimilarNotice match={similar} data={data} busy={!!similarBusy} onAction={onSimilar} />
        )}

        {draft.source === "ai" && draft.ai_evidence && (
          <button
            type="button"
            onClick={() => setShowEvidence((v) => !v)}
            title={showEvidence ? "Mostrar menos" : "Mostrar o trecho inteiro"}
            className={cn("block w-full text-left text-xs italic text-muted-foreground hover:text-foreground", !showEvidence && "truncate")}
          >
            {draft.ai_timestamp && draft.ai_timestamp !== "00:00:00" && <span className="mr-1 font-mono not-italic">[{draft.ai_timestamp}]</span>}"
            {draft.ai_evidence}"
          </button>
        )}
        {draft.source === "ai" && draft.ai_note && <p className="text-[11px] text-warning">{draft.ai_note}</p>}
      </div>

      <div className="flex shrink-0 items-center">
        {pendingAi && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-primary"
            aria-label="Confirmar sugestão"
            title="Confirmar sugestão"
            onClick={() => onChange({ confirm: true })}
          >
            <Check className="h-4 w-4" />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Editar atividade" title="Editar tudo" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          aria-label={draft.kind === "new" ? "Excluir atividade" : "Tirar do planning"}
          title={draft.kind === "new" ? "Excluir" : "Tirar do planning (a tarefa continua no backlog)"}
          onClick={onDelete}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

/** Linha amarela: "Parece a SF-12 …". Quem decide é o Admin; a IA nunca junta sozinha. */
function SimilarNotice({
  match,
  data,
  busy,
  onAction,
}: {
  match: SimilarMatch;
  data: PlanningData;
  busy: boolean;
  onAction: (action: SimilarAction) => void;
}) {
  const label = similarLabel(match, (id) => (id ? data.projectName.get(id) ?? "outro projeto" : "projeto a definir"));
  const canUse = match.type === "task" && match.task.where === "backlog" && !match.inPlanning;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs">
      <Copy className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1 basis-56 text-foreground">{label}</span>
      <div className="flex shrink-0 items-center gap-1">
        {canUse ? (
          <Button size="sm" variant="outline" className="h-7 bg-card text-xs" disabled={busy} onClick={() => onAction("use")}
            title="Esta atividade vira a tarefa que já existe (puxada do backlog para a semana)">
            Usar a existente
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="h-7 bg-card text-xs" disabled={busy} onClick={() => onAction("delete")}>
            {match.type === "task" && match.task.where === "sprint" && !match.inPlanning ? "Excluir sugestão" : "Excluir esta"}
          </Button>
        )}
        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={busy} onClick={() => onAction("other")}
          title="Não são a mesma coisa: parar de avisar">
          É outra
        </Button>
      </div>
    </div>
  );
}
