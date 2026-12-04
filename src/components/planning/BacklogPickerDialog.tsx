import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Search } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { profileLabel } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { addBacklogTasks, fetchProjectBacklog } from "@/lib/planning";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/work-time";
import type { PlanningData } from "@/components/planning/planning-context";

/** Puxar tarefas que já existem no backlog de um projeto para a semana. */
export function BacklogPickerDialog({
  data,
  open,
  onOpenChange,
}: {
  data: PlanningData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [projectId, setProjectId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setPicked(new Set());
      setSearch("");
    }
  }, [open]);

  const { data: tasks = [], isPending } = useQuery({
    queryKey: ["planning-backlog", projectId],
    queryFn: () => fetchProjectBacklog(projectId),
    enabled: open && !!projectId,
  });

  const already = useMemo(() => new Set(data.drafts.map((d) => d.task_id).filter(Boolean) as string[]), [data.drafts]);
  const visible = tasks.filter((t) => !search.trim() || t.title.toLowerCase().includes(search.trim().toLowerCase()));

  const add = useMutation({
    mutationFn: () => addBacklogTasks(data.planning.id, tasks.filter((t) => picked.has(t.id))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      toast.success(`${picked.size} ${picked.size === 1 ? "tarefa puxada" : "tarefas puxadas"} para a semana.`);
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5 text-primary" /> Puxar do backlog
          </DialogTitle>
          <DialogDescription>Escolha o projeto e marque as tarefas que entram nesta semana.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Projeto</Label>
              <Select
                value={projectId}
                onValueChange={(v) => {
                  setProjectId(v);
                  setPicked(new Set());
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Escolha o projeto" />
                </SelectTrigger>
                <SelectContent>
                  {data.plannableProjects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="backlog-search">Buscar</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="backlog-search" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} disabled={!projectId} />
              </div>
            </div>
          </div>

          {!projectId ? (
            <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Escolha um projeto para ver o backlog dele.</p>
          ) : isPending ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 rounded-md" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {search ? "Nenhuma tarefa com esse nome." : "O backlog deste projeto está vazio."}
            </p>
          ) : (
            <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
              {visible.map((t) => {
                const inPlan = already.has(t.id);
                const checked = picked.has(t.id);
                return (
                  <li key={t.id} className={cn("flex items-start gap-3 px-3 py-2.5 text-sm", checked && "bg-primary/5", inPlan && "opacity-60")}>
                    <Checkbox
                      className="mt-0.5"
                      checked={inPlan || checked}
                      disabled={inPlan}
                      onCheckedChange={() => toggle(t.id)}
                      aria-label={`Puxar ${t.title}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{t.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {inPlan
                          ? "Já está no planning"
                          : [
                              t.assignee_id ? profileLabel(data.profileIndex.get(t.assignee_id)) : "Sem responsável",
                              t.estimated_minutes ? formatMinutes(t.estimated_minutes) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                      </p>
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", priorityColors[t.priority] ?? priorityColors.medium)}>
                      {priorityLabels[t.priority] ?? t.priority}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={add.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => add.mutate()} disabled={!picked.size || add.isPending}>
            {add.isPending ? "Puxando..." : picked.size ? `Puxar ${picked.size}` : "Puxar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
