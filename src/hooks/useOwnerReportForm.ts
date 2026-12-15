import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchOwnerReportConfig,
  saveOwnerReportConfig,
  validateRecipients,
  type OwnerRecipient,
} from "@/lib/project-owner-reports";

export const blankOwner = (): OwnerRecipient => ({ name: "", email: "" });

/** Resumo para o dono dentro de Editar projeto: quem salva é o botão da janela. */
export function useOwnerReportForm(projectId: string, active: boolean) {
  const queryClient = useQueryClient();
  const { data: saved, isError } = useQuery({
    queryKey: ["owner-report", projectId],
    queryFn: () => fetchOwnerReportConfig(projectId),
    enabled: active,
    // Não troca o que a pessoa está digitando.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState<OwnerRecipient[]>([blankOwner()]);

  useEffect(() => {
    if (!saved) return;
    setEnabled(saved.enabled);
    setRows(saved.recipients.length ? saved.recipients : [blankOwner()]);
  }, [saved]);

  const checked = validateRecipients(rows);
  const dirty =
    !!saved &&
    (enabled !== saved.enabled ||
      !!checked.error ||
      JSON.stringify(checked.valid) !== JSON.stringify(saved.recipients));
  const error =
    checked.error ?? (enabled && !checked.valid.length ? "Informe pelo menos um e-mail para ligar o resumo." : null);

  return {
    status: isError ? ("error" as const) : saved ? ("ready" as const) : ("loading" as const),
    enabled,
    setEnabled,
    rows,
    setRows,
    dirty,
    error,
    save: async () => {
      await saveOwnerReportConfig(projectId, { enabled, recipients: checked.valid });
      queryClient.invalidateQueries({ queryKey: ["owner-report", projectId] });
      queryClient.invalidateQueries({ queryKey: ["owner-report-enabled"] });
    },
  };
}

export type OwnerReportForm = ReturnType<typeof useOwnerReportForm>;
