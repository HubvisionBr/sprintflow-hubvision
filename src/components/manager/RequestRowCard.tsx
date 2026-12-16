import { AlertTriangle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IMPORTANCE, rowDoubts, rowReason, type RequestContext, type RequestRow } from "@/lib/manager-request";
import { cn } from "@/lib/utils";

const NONE = "none";

/** Uma atividade sugerida: marcar, título, projeto, pessoa, importância e o motivo. */
export function RequestRowCard({
  row,
  ctx,
  disabled,
  onChange,
  onProject,
}: {
  row: RequestRow;
  ctx: RequestContext;
  disabled: boolean;
  onChange: (patch: Partial<RequestRow>) => void;
  onProject: (projectId: string | null) => void;
}) {
  const doubts = rowDoubts(row);
  const reason = rowReason(row);
  const off = disabled || !row.keep;
  // Quem já é do projeto aparece primeiro.
  const team = new Set(ctx.projects.find((p) => p.id === row.projectId)?.team);
  const people = [...ctx.people].sort((a, b) => Number(team.has(b.id)) - Number(team.has(a.id)));
  const joins = row.personId && row.projectId && !team.has(row.personId);

  return (
    <div className="flex gap-3 p-4">
      <Checkbox
        className="mt-3"
        checked={row.keep}
        disabled={disabled}
        onCheckedChange={(v) => onChange({ keep: v === true })}
        aria-label={`Criar ${row.title}`}
      />
      <div className={cn("min-w-0 flex-1 space-y-2.5 transition-opacity", !row.keep && "opacity-50")}>
        <div>
          <Input
            value={row.title}
            maxLength={200}
            disabled={off}
            aria-label="Título"
            onChange={(e) => onChange({ title: e.target.value })}
            className="-ml-2 h-10 w-[calc(100%+0.5rem)] border-transparent bg-transparent px-2 font-medium hover:border-input focus-visible:ring-offset-0"
          />
          {row.description && <p className="line-clamp-3 text-sm text-muted-foreground">{row.description}</p>}
        </div>
        <div className="grid gap-2 sm:grid-cols-[1.3fr_1.2fr_0.8fr]">
          <Select value={row.projectId ?? NONE} disabled={off} onValueChange={(v) => onProject(v === NONE ? null : v)}>
            <SelectTrigger aria-label="Projeto" className={cn("min-w-0", !row.projectId && "border-warning/50")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Backlog sem projeto</SelectItem>
              {ctx.projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={row.personId ?? NONE}
            disabled={off}
            onValueChange={(v) => onChange({ personId: v === NONE ? null : v, personFixed: true, personWhy: "" })}
          >
            <SelectTrigger aria-label="Pessoa" className="min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sem pessoa</SelectItem>
              {people.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                  {team.size > 0 && !team.has(p.id) && " (fora da equipe)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={row.priority} disabled={off} onValueChange={(priority) => onChange({ priority })}>
            <SelectTrigger aria-label="Importância" className={cn("min-w-0", row.priority === "critical" && "border-destructive/50 font-medium text-destructive")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {IMPORTANCE.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {(reason || joins) && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {reason}
            {joins && " Esta pessoa entra na equipe do projeto."}
          </p>
        )}
        {doubts.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{doubts.join(" ")}</span>
          </p>
        )}
      </div>
    </div>
  );
}
