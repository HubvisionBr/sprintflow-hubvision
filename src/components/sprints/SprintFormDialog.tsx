import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, CalendarRange, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/DatePicker";
import { notifyError } from "@/lib/errors";
import { cn, parseLocalDate } from "@/lib/utils";
import {
  createTeamSprint,
  findOverlaps,
  SPRINT_QUERY_KEYS,
  setSprintProjects,
  updateSprintDetails,
  type TeamSprint,
} from "@/lib/team-sprints";

type ProjectOption = { id: string; name: string; status: string | null; project_type: string | null };

const shortDate = (d: string) => (parseLocalDate(d) ? format(parseLocalDate(d)!, "dd/MM") : d);

/**
 * Cadastrar ou editar sprint da equipe: nome, objetivo, datas e os projetos que
 * participam. Mostra ao vivo se as datas cruzam com outras sprints abertas:
 *   vermelho → o mesmo projeto em duas sprints ao mesmo tempo (pede confirmação);
 *   amarelo  → só as datas se cruzam (informativo).
 */
export function SprintFormDialog({
  open,
  sprint,
  defaultProjectIds = [],
  allSprints,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = nova sprint. */
  sprint: TeamSprint | null;
  defaultProjectIds?: string[];
  /** Sprints que a pessoa enxerga, para conferir sobreposição. */
  allSprints: TeamSprint[];
  onOpenChange: (open: boolean) => void;
  onSaved?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const editing = !!sprint;

  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [justification, setJustification] = useState("");
  const [confirmOverlap, setConfirmOverlap] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(sprint?.title ?? "");
    setGoal(sprint?.goal ?? "");
    setStart(sprint?.start_date ?? "");
    setEnd(sprint?.end_date ?? "");
    setProjectIds(sprint?.project_ids ?? defaultProjectIds);
    setJustification("");
    setConfirmOverlap(false);
    // defaultProjectIds muda de referência a cada render; só reinicia ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sprint?.id]);

  const { data: projects = [] } = useQuery({
    queryKey: ["sprint-form-projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, name, status, project_type")
        .order("name");
      if (error) throw error;
      // Diário de atividades não tem sprints.
      return ((data ?? []) as ProjectOption[]).filter((p) => p.project_type !== "log");
    },
    enabled: open,
  });
  const nameOf = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);
  // Ativos primeiro; projetos já escolhidos aparecem mesmo se não estiverem ativos.
  const options = projects.filter((p) => (p.status ?? "active") === "active" || projectIds.includes(p.id));

  const removed = editing ? (sprint?.project_ids ?? []).filter((id) => !projectIds.includes(id)) : [];
  const overlaps = findOverlaps({ id: sprint?.id, start_date: start, end_date: end, project_ids: projectIds }, allSprints);
  useEffect(() => setConfirmOverlap(false), [start, end, projectIds.length]);

  const datesOk = !!start && !!end && end >= start;
  const valid =
    title.trim().length >= 2 &&
    datesOk &&
    projectIds.length > 0 &&
    (removed.length === 0 || justification.trim().length >= 10) &&
    (overlaps.strong.length === 0 || confirmOverlap);

  const save = useMutation({
    mutationFn: async () => {
      if (!sprint) {
        return createTeamSprint({ title, goal, start_date: start, end_date: end, project_ids: projectIds });
      }
      await updateSprintDetails(sprint.id, { title, goal, start_date: start, end_date: end });
      const changed =
        projectIds.length !== sprint.project_ids.length || projectIds.some((id) => !sprint.project_ids.includes(id));
      if (changed) {
        const moved = await setSprintProjects(sprint.id, projectIds, justification);
        if (moved) toast.info(`${moved} tarefa${moved > 1 ? "s" : ""} aberta${moved > 1 ? "s voltaram" : " voltou"} para o backlog.`);
      }
      return sprint.id;
    },
    onSuccess: (id) => {
      for (const key of SPRINT_QUERY_KEYS) queryClient.invalidateQueries({ queryKey: key });
      toast.success(editing ? "Sprint atualizada." : "Sprint criada.");
      onSaved?.(id);
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const toggleProject = (id: string, checked: boolean) =>
    setProjectIds((cur) => (checked ? [...cur, id] : cur.filter((x) => x !== id)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-primary" />
            {editing ? "Editar sprint" : "Nova sprint da equipe"}
          </DialogTitle>
          <DialogDescription>
            Uma sprint pode reunir vários projetos. Cada pessoa vê só as tarefas dos projetos de que participa.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sprint-title">Nome</Label>
            <Input
              id="sprint-title"
              placeholder="Ex: Sprint 48"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sprint-goal">Objetivo (opcional)</Label>
            <Textarea
              id="sprint-goal"
              rows={2}
              className="resize-none"
              placeholder="O que a equipe quer entregar nesta sprint?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Início</Label>
              <DatePicker value={start} onChange={setStart} placeholder="Data de início" />
            </div>
            <div className="space-y-2">
              <Label>Fim</Label>
              <DatePicker value={end} onChange={setEnd} placeholder="Data de fim" />
            </div>
          </div>
          {start && end && end < start && (
            <p className="text-xs text-destructive">O fim precisa ser no mesmo dia ou depois do início.</p>
          )}

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label>Projetos da sprint</Label>
              <span className="text-xs text-muted-foreground">
                {projectIds.length} {projectIds.length === 1 ? "escolhido" : "escolhidos"}
              </span>
            </div>
            <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
              {options.length === 0 && <p className="p-2 text-sm text-muted-foreground">Nenhum projeto disponível.</p>}
              {options.map((p) => (
                <Label
                  key={p.id}
                  htmlFor={`sprint-project-${p.id}`}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm font-normal hover:bg-muted"
                >
                  <Checkbox
                    id={`sprint-project-${p.id}`}
                    checked={projectIds.includes(p.id)}
                    onCheckedChange={(v) => toggleProject(p.id, v === true)}
                  />
                  <span className="truncate">{p.name}</span>
                </Label>
              ))}
            </div>
          </div>

          {removed.length > 0 && (
            <div className="space-y-2 rounded-md border border-warning/30 bg-warning/10 p-3">
              <p className="text-sm">
                Saindo da sprint: <strong>{removed.map((id) => nameOf.get(id) ?? "projeto").join(", ")}</strong>. As tarefas
                abertas desses projetos voltam para o backlog deles.
              </p>
              <Label htmlFor="sprint-remove-why" className="text-xs">
                Por que o projeto sai da sprint? <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="sprint-remove-why"
                rows={2}
                className="bg-background"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Ex: O projeto foi pausado pelo cliente."
              />
            </div>
          )}

          {overlaps.strong.length > 0 && (
            <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-medium text-destructive">
                <AlertTriangle className="h-4 w-4" /> Projeto em duas sprints ao mesmo tempo
              </p>
              <ul className="space-y-1 text-muted-foreground">
                {overlaps.strong.map((o) => (
                  <li key={o.sprint.id}>
                    <strong className="text-foreground">{o.sharedProjectIds.map((id) => nameOf.get(id) ?? "Projeto").join(", ")}</strong>{" "}
                    já está em <strong className="text-foreground">{o.sprint.title}</strong> ({shortDate(o.sprint.start_date)} a{" "}
                    {shortDate(o.sprint.end_date)}).
                  </li>
                ))}
              </ul>
              <Label htmlFor="sprint-confirm-overlap" className="flex cursor-pointer items-center gap-2 pt-1 font-normal">
                <Checkbox
                  id="sprint-confirm-overlap"
                  checked={confirmOverlap}
                  onCheckedChange={(v) => setConfirmOverlap(v === true)}
                />
                Entendi, salvar mesmo assim
              </Label>
            </div>
          )}

          {overlaps.weak.length > 0 && (
            <div className={cn("flex items-start gap-2 rounded-md border border-info/30 bg-info/5 p-3 text-sm text-muted-foreground")}>
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
              <p>
                As datas também cruzam com {overlaps.weak.map((o) => o.sprint.title).join(", ")}, mas sem projeto em comum.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Salvando..." : editing ? "Salvar" : "Criar sprint"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
