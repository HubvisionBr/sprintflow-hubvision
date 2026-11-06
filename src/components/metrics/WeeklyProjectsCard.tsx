import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { notifyError } from "@/lib/errors";

export type ReportProject = {
  id: string;
  name: string;
  status: string;
  project_type: string;
  in_weekly_report: boolean;
};

/** Escolhe o que é externo: só esses projetos aparecem no relatório do grupo geral. */
export function WeeklyProjectsCard({ projects }: { projects: ReportProject[] }) {
  const queryClient = useQueryClient();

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
    <Card className="min-w-0 p-4 md:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Projetos no relatório semanal</h3>
        <p className="text-xs text-muted-foreground">
          Só o progresso dos projetos ligados aqui vai para o grupo geral. O resto é tratado como interno.
          {" "}
          {included === 0 ? "Nenhum projeto ligado ainda." : `${included} ligado${included > 1 ? "s" : ""}.`}
        </p>
      </div>
      {projects.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum projeto encontrado.</p>
      ) : (
        <ul className="max-h-80 divide-y divide-border/70 overflow-y-auto pr-1">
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
    </Card>
  );
}
