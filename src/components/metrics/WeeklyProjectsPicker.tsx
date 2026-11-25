import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

export type ReportProject = {
  id: string;
  name: string;
  status: string;
  project_type: string;
  in_weekly_report: boolean;
};

/**
 * Escolhe o que é externo: só esses projetos aparecem no relatório do grupo geral.
 * Fica dentro do cartão do relatório semanal: um resumo ("6 de 14") e a lista num diálogo.
 */
export function WeeklyProjectsPicker({ projects }: { projects: ReportProject[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const toggle = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase.from("projects").update({ in_weekly_report: value }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, value }) => {
      await queryClient.cancelQueries({ queryKey: ["report-projects"] });
      const previous = queryClient.getQueryData<ReportProject[]>(["report-projects"]);
      queryClient.setQueryData<ReportProject[]>(["report-projects"], (old) =>
        old?.map((p) => (p.id === id ? { ...p, in_weekly_report: value } : p))
      );
      return { previous };
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(["report-projects"], ctx.previous);
      notifyError(e);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["report-projects"] }),
  });

  const included = projects.filter((p) => p.in_weekly_report).length;
  const sorted = [...projects].sort(
    (a, b) => Number(b.in_weekly_report) - Number(a.in_weekly_report) || a.name.localeCompare(b.name)
  );

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-xs font-medium">Projetos no relatório</p>
          <p className={cn("text-xs", included ? "text-muted-foreground" : "text-destructive")}>
            {included ? `${included} de ${projects.length} ligados` : "Nenhum projeto ligado"}
          </p>
        </div>
      </div>
      <Button variant="outline" size="sm" className="h-8 shrink-0 text-xs" onClick={() => setOpen(true)}>
        Escolher
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Projetos no relatório semanal</DialogTitle>
            <DialogDescription>
              Só o progresso dos projetos ligados aqui vai para o grupo geral. O resto é tratado como interno.
              Cada mudança é salva na hora.
            </DialogDescription>
          </DialogHeader>
          {projects.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhum projeto encontrado.</p>
          ) : (
            <ul className="-mx-1 max-h-[60vh] divide-y divide-border/70 overflow-y-auto px-1">
              {sorted.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.project_type === "log" ? "Diário de atividades" : "Projeto"}
                      {p.status !== "active" ? ` · ${p.status === "completed" ? "concluído" : "suspenso"}` : ""}
                    </p>
                  </div>
                  <Switch
                    checked={p.in_weekly_report}
                    onCheckedChange={(value) => toggle.mutate({ id: p.id, value })}
                    aria-label={`Incluir ${p.name} no relatório semanal`}
                  />
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
