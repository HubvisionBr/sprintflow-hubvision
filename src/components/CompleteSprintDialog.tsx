import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CheckCircle2 } from "lucide-react";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { nextSprintDates, nextSprintTitle } from "@/lib/sprint-close";

export type SprintToClose = {
  id: string;
  title: string;
  project_id: string | null;
  start_date: string;
  end_date: string;
};

type Destination = "next" | "new" | "backlog" | "keep";

/**
 * Encerrar sprint (inspirado em Jira e Notion): mostra o placar e pergunta para onde vai
 * o que ficou aberto. O banco (complete_sprint) guarda a foto do encerramento, soma o
 * "sobrou de sprint" das tarefas e fecha a sprint numa transação só.
 */
export function CompleteSprintDialog({
  sprint,
  onOpenChange,
  onCompleted,
}: {
  sprint: SprintToClose | null;
  onOpenChange: (open: boolean) => void;
  onCompleted?: (sprint: SprintToClose) => void;
}) {
  const queryClient = useQueryClient();
  const open = !!sprint;

  const { data, isPending } = useQuery({
    queryKey: ["complete-sprint", sprint?.id],
    enabled: open,
    queryFn: async () => {
      // Projetos desta sprint (a da equipe pode ter vários).
      const { data: links } = await supabase.from("sprint_projects").select("project_id").eq("sprint_id", sprint!.id);
      const projectIds = (links ?? []).map((l) => l.project_id);
      if (!projectIds.length && sprint!.project_id) projectIds.push(sprint!.project_id);

      const [tasksRes, sprintsRes] = await Promise.all([
        supabase.from("roadmap_items").select("*").eq("sprint_id", sprint!.id),
        projectIds.length
          ? supabase
              .from("sprints")
              .select("id, title, start_date, end_date, status, sprint_projects!inner(project_id)")
              .in("sprint_projects.project_id", projectIds)
              .neq("status", "completed")
              .neq("id", sprint!.id)
              .order("start_date", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (sprintsRes.error) throw sprintsRes.error;
      const tasks = tasksRes.data ?? [];
      // A mesma sprint aparece uma vez por projeto em comum: deixa uma só.
      const unique = new Map<string, { id: string; title: string; start_date: string; end_date: string }>();
      for (const s of (sprintsRes.data ?? []) as unknown as { id: string; title: string; start_date: string; end_date: string }[]) {
        unique.set(s.id, s);
      }
      return {
        done: tasks.filter((t) => t.status === "done").length,
        open: tasks.filter((t) => t.status !== "done").length,
        addedAfterStart: tasks.filter((t) => (t as { added_after_sprint_start?: boolean }).added_after_sprint_start).length,
        openSprints: [...unique.values()],
        projectIds,
      };
    },
  });

  const [destination, setDestination] = useState<Destination>("backlog");
  const [targetId, setTargetId] = useState<string>("");
  const [newTitle, setNewTitle] = useState("");

  // Padrão: a próxima sprint aberta; se não houver, criar uma.
  useEffect(() => {
    if (!sprint || !data) return;
    const first = data.openSprints[0];
    setTargetId(first?.id ?? "");
    setDestination(first ? "next" : "new");
    setNewTitle(nextSprintTitle(sprint.title));
  }, [sprint, data]);

  const newDates = useMemo(
    () => (sprint ? nextSprintDates(sprint.start_date, sprint.end_date) : null),
    [sprint]
  );

  const complete = useMutation({
    mutationFn: async () => {
      if (!sprint) return;
      let dest: "next" | "backlog" | "keep" = destination === "new" ? "next" : destination;
      let target: string | undefined = destination === "next" ? targetId : undefined;

      if (data?.open && destination === "new") {
        if (!newTitle.trim()) throw new Error("Dê um nome para a nova sprint.");
        // A sprint nova leva os mesmos projetos desta.
        const { data: created, error } = await supabase.rpc("create_team_sprint", {
          _title: newTitle.trim(),
          _goal: null,
          _start_date: newDates!.start_date,
          _end_date: newDates!.end_date,
          _project_ids: data.projectIds,
        });
        if (error) throw error;
        target = created as string;
      }
      if (!data?.open) {
        dest = "keep";
        target = undefined;
      }
      if (dest === "next" && !target) throw new Error("Escolha a sprint que recebe as tarefas abertas.");

      const { error } = await supabase.rpc("complete_sprint", {
        _sprint_id: sprint.id,
        _destination: dest,
        ...(target ? { _target_sprint_id: target } : {}),
      });
      if (error) {
        // Banco ainda sem a migration da Onda 1: encerra do jeito antigo.
        if (error.code === "PGRST202") {
          const { error: e2 } = await supabase
            .from("sprints")
            .update({ status: "completed", finished_at: new Date().toISOString() })
            .eq("id", sprint.id);
          if (e2) throw e2;
          return;
        }
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      queryClient.invalidateQueries({ queryKey: ["sprint"] });
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      queryClient.invalidateQueries({ queryKey: ["sprint_tasks_summary"] });
      queryClient.invalidateQueries({ queryKey: ["team-sprints"] });
      queryClient.invalidateQueries({ queryKey: ["task-events"] });
      const closed = sprint!;
      onOpenChange(false);
      onCompleted?.(closed);
    },
    onError: (e) => notifyError(e, "Não foi possível encerrar a sprint."),
  });

  const fmt = (d: string) => format(parseISO(d), "dd/MM", { locale: ptBR });

  return (
    <Dialog open={open} onOpenChange={(o) => !complete.isPending && onOpenChange(o)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Encerrar {sprint?.title}</DialogTitle>
          <DialogDescription>
            O SprintFlow guarda a foto do encerramento para a retrospectiva e os troféus.
          </DialogDescription>
        </DialogHeader>

        {isPending || !data ? (
          <div className="space-y-3">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-28 rounded-lg" />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Concluídas" value={data.done} tone="success" />
              <Stat label="Abertas" value={data.open} tone={data.open ? "warning" : undefined} />
              <Stat
                label="Entraram depois"
                value={data.addedAfterStart}
                title="Tarefas que entraram na sprint depois do dia de início (mudança de escopo)"
              />
            </div>

            {data.open === 0 ? (
              <p className="flex items-center gap-2 rounded-lg bg-success/10 p-3 text-sm text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Tudo concluído. É só encerrar.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm font-medium">
                  Para onde vão as {data.open} tarefa{data.open > 1 ? "s" : ""} abertas?
                </p>
                <RadioGroup
                  value={destination}
                  onValueChange={(v) => setDestination(v as Destination)}
                  className="gap-2"
                >
                  {data.openSprints.length > 0 && (
                    <Option value="next" current={destination} label="Para outra sprint aberta">
                      <Select value={targetId} onValueChange={setTargetId} disabled={destination !== "next"}>
                        <SelectTrigger className="mt-2 h-9">
                          <SelectValue placeholder="Escolha a sprint" />
                        </SelectTrigger>
                        <SelectContent>
                          {data.openSprints.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.title} · {fmt(s.start_date)} a {fmt(s.end_date)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Option>
                  )}
                  <Option value="new" current={destination} label="Criar a próxima sprint">
                    <div className="mt-2 flex items-center gap-2">
                      <Input
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        disabled={destination !== "new"}
                        className="h-9"
                        aria-label="Nome da nova sprint"
                      />
                      {newDates && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {fmt(newDates.start_date)} a {fmt(newDates.end_date)}
                        </span>
                      )}
                    </div>
                  </Option>
                  <Option
                    value="backlog"
                    current={destination}
                    label="Voltar para o backlog do projeto"
                    hint="Saem da sprint e esperam um novo planejamento."
                  />
                  <Option
                    value="keep"
                    current={destination}
                    label="Deixar nesta sprint"
                    hint="Ficam registradas como não entregues na sprint encerrada."
                  />
                </RadioGroup>
                {destination !== "keep" && (
                  <p className="text-xs text-muted-foreground">
                    Cada tarefa que sai daqui ganha a marca "sobrou de 1 sprint" no detalhe.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={complete.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => complete.mutate()} disabled={!data || complete.isPending}>
            {complete.isPending ? "Encerrando..." : "Encerrar sprint"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({
  label,
  value,
  tone,
  title,
}: {
  label: string;
  value: number;
  tone?: "success" | "warning";
  title?: string;
}) {
  return (
    <div className="rounded-lg border border-border p-3" title={title}>
      <p
        className={cn(
          "font-display text-2xl font-semibold tabular-nums",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning"
        )}
      >
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Option({
  value,
  current,
  label,
  hint,
  children,
}: {
  value: Destination;
  current: Destination;
  label: string;
  hint?: string;
  children?: React.ReactNode;
}) {
  const id = `close-dest-${value}`;
  return (
    <div
      className={cn(
        "rounded-lg border p-3 transition-colors",
        current === value ? "border-primary/50 bg-primary/5" : "border-border"
      )}
    >
      <div className="flex items-start gap-2.5">
        <RadioGroupItem value={value} id={id} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <Label htmlFor={id} className="cursor-pointer text-sm font-medium">
            {label}
          </Label>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
