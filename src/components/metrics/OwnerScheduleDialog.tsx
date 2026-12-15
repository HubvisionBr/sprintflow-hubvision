import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import {
  updateOwnerReportSettings,
  type EnabledOwnerProject,
  type OwnerReportSettings,
} from "@/lib/project-owner-reports";
import { DispatchDialog, ScheduleFields } from "./DispatchDialog";

/** Dias e horário do resumo para os donos. Quem recebe fica em cada projeto. Monte só quando abrir. */
export function OwnerScheduleDialog({
  settings,
  projects,
  onClose,
}: {
  settings: OwnerReportSettings;
  projects: EnabledOwnerProject[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [sendHour, setSendHour] = useState(settings.send_hour);
  const [weekdays, setWeekdays] = useState<string[]>(settings.weekdays.map(String));
  const days = weekdays.map(Number).sort((a, b) => a - b);
  const dirty =
    sendHour !== settings.send_hour || days.join(",") !== [...settings.weekdays].sort((a, b) => a - b).join(",");

  const save = useMutation({
    mutationFn: async () => {
      if (!days.length) throw new Error("Escolha pelo menos um dia da semana.");
      await updateOwnerReportSettings({ send_hour: sendHour, weekdays: days });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-report-settings"] });
      toast.success("Configuração salva");
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  return (
    <DispatchDialog
      open
      onOpenChange={(v) => !v && !save.isPending && onClose()}
      title="Resumo para os donos"
      description="Cada dono recebe por e-mail o que andou no projeto dele. Sem movimento, não sai e-mail."
      footer={
        <Button size="sm" className="ml-auto" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
          {save.isPending ? "Salvando..." : "Salvar"}
        </Button>
      }
    >
      <ScheduleFields
        id="owners"
        hour={sendHour}
        onHourChange={setSendHour}
        weekdays={weekdays}
        onWeekdaysChange={setWeekdays}
      />
      <div className="space-y-2">
        <p className="text-sm font-medium">Projetos com o resumo ligado</p>
        {projects.length > 0 && (
          <ul className="divide-y divide-border/70 rounded-lg border border-border">
            {projects.map((p) => (
              <li key={p.project_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{p.project_name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {p.recipients} {p.recipients === 1 ? "dono" : "donos"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Para ligar em um projeto e escolher quem recebe: Projetos, menu do projeto, Editar projeto.
        </p>
      </div>
    </DispatchDialog>
  );
}
