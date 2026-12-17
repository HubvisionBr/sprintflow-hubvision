import { AlertCircle, Check, Pencil, Sparkles, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel } from "@/hooks/useProfiles";
import { DRAFT_KIND_LABEL, draftIssues, joinsProject, type DraftKind, type PlanningDraft } from "@/lib/planning";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

/** Uma atividade do planning numa lista: título, projeto, responsável, tempo e o que falta. */
export function DraftRow({
  draft,
  data,
  compact,
  onEdit,
  onDelete,
  onConfirm,
}: {
  draft: PlanningDraft;
  data: PlanningData;
  /** Na revisão por pessoa: sem responsável e sem ações de excluir. */
  compact?: boolean;
  onEdit: (d: PlanningDraft) => void;
  onDelete?: (d: PlanningDraft) => void;
  /** Confirmar sugestão da IA (aparece só nas que estão a revisar). */
  onConfirm?: (d: PlanningDraft) => void;
}) {
  const issues = draftIssues(draft, undefined, data.participants);
  const joins = joinsProject(draft, data.membersByProject);
  const person = draft.assignee_id ? data.profileIndex.get(draft.assignee_id) : null;
  const project = draft.project_id ? data.projectName.get(draft.project_id) : null;

  return (
    <div
      className={cn(
        "group flex items-start gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/40",
        issues.length > 0 && "bg-warning/5"
      )}
    >
      <button type="button" onClick={() => onEdit(draft)} className="min-w-0 flex-1 text-left">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium group-hover:text-primary">{draft.title || "Sem título"}</span>
          {draft.source === "ai" && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[11px] font-medium",
                draft.review_status === "pending" ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"
              )}
            >
              <Sparkles className="h-3 w-3" /> {draft.review_status === "pending" ? "Sugerida pela IA" : "IA · revisada"}
            </span>
          )}
          {draft.kind !== "new" && (
            <span className="rounded-full border border-info/30 bg-info/10 px-1.5 py-0 text-[11px] font-medium text-info">
              {DRAFT_KIND_LABEL[draft.kind as DraftKind]}
            </span>
          )}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className={cn(!project && "font-medium text-warning")}>{project ?? "Projeto a definir"}</span>
          {!compact && (
            <>
              <span aria-hidden>·</span>
              {person ? (
                <span className="inline-flex items-center gap-1.5">
                  <UserAvatar profile={person} className="h-4 w-4 text-[8px]" />
                  {profileLabel(person)}
                </span>
              ) : (
                <span className="font-medium text-warning">Responsável a definir</span>
              )}
            </>
          )}
          <span aria-hidden>·</span>
          <span className="tabular-nums">{draft.estimated_minutes != null ? formatMinutes(draft.estimated_minutes) : "sem tempo"}</span>
        </span>
        {draft.source === "ai" && !compact && draft.ai_evidence && (
          <span className="mt-1 block truncate text-xs italic text-muted-foreground" title={draft.ai_evidence}>
            {draft.ai_timestamp && <span className="mr-1 font-mono not-italic">[{draft.ai_timestamp}]</span>}"{draft.ai_evidence}"
          </span>
        )}
        {draft.source === "ai" && draft.ai_note && (
          <span className="mt-1 block text-[11px] text-warning">{draft.ai_note}</span>
        )}
        {joins && (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-info/30 bg-info/10 px-1.5 text-[11px] font-medium text-info">
            <UserPlus className="h-3 w-3" /> {compact ? "Entra" : `${profileLabel(person)} entra`} no projeto {project} ao finalizar
          </span>
        )}
        {issues.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {issues.map((i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-1.5 text-[11px] font-medium text-warning">
                <AlertCircle className="h-3 w-3" /> {i}
              </span>
            ))}
          </span>
        )}
      </button>
      <span className={cn("hidden shrink-0 rounded-full px-2 py-0.5 text-xs sm:inline", priorityColors[draft.priority] ?? priorityColors.medium)}>
        {priorityLabels[draft.priority] ?? draft.priority}
      </span>
      <div className="flex shrink-0 items-center">
        {onConfirm && draft.source === "ai" && draft.review_status === "pending" && (
          <Button variant="ghost" size="icon" className="h-7 w-7 text-primary" aria-label="Confirmar sugestão" title="Confirmar sugestão" onClick={() => onConfirm(draft)}>
            <Check className="h-4 w-4" />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Editar atividade" onClick={() => onEdit(draft)}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            aria-label={draft.kind === "new" ? "Excluir atividade" : "Tirar do planning"}
            title={draft.kind === "new" ? "Excluir" : "Tirar do planning (a tarefa continua no backlog)"}
            onClick={() => onDelete(draft)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}
