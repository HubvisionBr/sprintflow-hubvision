import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Mail, MessageCircle, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DispatchRow } from "@/components/metrics/DispatchRow";
import { NotificationEmailDialog } from "@/components/metrics/NotificationEmailDialog";
import { OwnerScheduleDialog } from "@/components/metrics/OwnerScheduleDialog";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { ReportSettingsDialog } from "@/components/metrics/ReportSettingsDialog";
import { SendHistory } from "@/components/metrics/SendHistory";
import { WeeklyProjectsPicker, type ReportProject } from "@/components/metrics/WeeklyProjectsPicker";
import { WeeklyTextsEditor } from "@/components/metrics/WeeklyTextsEditor";
import { notifyError } from "@/lib/errors";
import { fetchNotificationSettings, updateNotificationSettings } from "@/lib/notification-email";
import {
  fetchEnabledOwnerProjects,
  fetchOwnerReportRunContent,
  fetchOwnerReportSettings,
  updateOwnerReportSettings,
} from "@/lib/project-owner-reports";
import { settingsSections } from "@/lib/sections";
import {
  configProblem,
  fetchLastRuns,
  fetchReportRunContent,
  invokeTeamReports,
  nextSendLabel,
  reportMeta,
  reportOrder,
  type ReportPreview,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";

type DispatchKey = ReportType | "owners" | "notices";

const nextLabel = (weekdays: number[], hour: number) => {
  const next = nextSendLabel(weekdays, hour);
  return next ? `próximo: ${next}` : null;
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Configurações → Disparos (só Admin): uma lista com tudo que sai sozinho. Os detalhes abrem em Configurar. */
export default function Dispatches() {
  const { data: isAdmin, isPending: adminPending } = useIsAdmin();
  const queryClient = useQueryClient();

  const { data: projects = [] } = useQuery({
    queryKey: ["report-projects"],
    queryFn: async () => {
      // "*" em vez das colunas nomeadas: funciona mesmo num banco sem hide_from_weekly.
      const { data, error } = await supabase.from("projects").select("*").order("name");
      if (error) throw error;
      return (data ?? []).map((p) => ({ ...p, hide_from_weekly: !!p.hide_from_weekly })) as ReportProject[];
    },
    enabled: !!isAdmin,
  });

  const { data: settings = [], isPending: settingsPending } = useQuery({
    queryKey: ["report-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("report_settings").select("*");
      if (error) throw error;
      return (data ?? []) as ReportSettings[];
    },
    enabled: !!isAdmin,
  });

  const { data: ownerSettings } = useQuery({
    queryKey: ["owner-report-settings"],
    queryFn: fetchOwnerReportSettings,
    enabled: !!isAdmin,
  });
  const { data: ownerProjects = [] } = useQuery({
    queryKey: ["owner-report-enabled"],
    queryFn: fetchEnabledOwnerProjects,
    enabled: !!isAdmin,
  });
  const { data: noticeSettings } = useQuery({
    queryKey: ["notification-settings"],
    queryFn: fetchNotificationSettings,
    enabled: !!isAdmin,
  });
  // Só para avisar na lista quando o último envio falhou.
  const { data: lastRuns } = useQuery({
    queryKey: ["report-runs", "last"],
    queryFn: fetchLastRuns,
    enabled: !!isAdmin,
    staleTime: 30_000,
  });

  const [configuring, setConfiguring] = useState<DispatchKey | null>(null);
  const settingsOf = (type: ReportType) => settings.find((s) => s.report_type === type);

  /** Ligar e desligar vale na hora. Se falta algo para sair, não liga e abre a configuração. */
  const toggle = useMutation({
    mutationFn: async ({ key, enabled }: { key: DispatchKey; enabled: boolean }) => {
      if (key === "owners") return updateOwnerReportSettings({ enabled });
      if (key === "notices") return updateNotificationSettings({ email_enabled: enabled });
      const { error } = await supabase.from("report_settings").update({ enabled }).eq("report_type", key);
      if (error) throw error;
    },
    onSuccess: (_d, { enabled }) => {
      toast.success(enabled ? "Envio ligado" : "Envio desligado");
    },
    onError: (e) => notifyError(e),
    onSettled: (_d, _e, { key }) =>
      queryClient.invalidateQueries({
        queryKey: [
          key === "owners" ? "owner-report-settings" : key === "notices" ? "notification-settings" : "report-settings",
        ],
      }),
  });

  const requestToggle = (key: DispatchKey, enabled: boolean) => {
    const s = key === "daily" || key === "weekly" ? settingsOf(key) : null;
    const problem = !enabled
      ? null
      : s
        ? configProblem(s)
        : key === "notices" && !noticeSettings?.webhook_url
          ? "Falta o webhook do n8n"
          : null;
    if (problem) {
      toast.error(`${problem}. Preencha para ligar.`);
      setConfiguring(key);
      return;
    }
    toggle.mutate({ key, enabled });
  };

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewContent | null>(null);

  /** Abre a janela já com o carregando e preenche quando o conteúdo chega. */
  const show = async (load: () => Promise<PreviewContent>, errorText: string) => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      setPreview(await load());
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, errorText);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openPreview = (type: ReportType) =>
    show(async () => {
      const r = await invokeTeamReports<ReportPreview>({ mode: "preview", type });
      return {
        title: `Prévia · ${reportMeta[type].title}`,
        subject: r.subject,
        // O assunto do semanal já traz o período; não repete.
        meta: r.subject.includes(r.period.label) ? undefined : r.period.label,
        text: r.text,
        html: r.html,
        document: r.document ?? null,
        warning: r.warning,
      };
    }, "Não foi possível gerar a prévia.");

  /** O conteúdo exato de um envio. Abrir de novo o mesmo não busca outra vez. */
  const openRun = (
    run: { id: string; created_at: string; subject: string | null; error: string | null },
    title: string,
    fetchContent: (id: string) => Promise<{ content_text: string | null; content_html: string | null }>,
  ) =>
    show(async () => {
      const content = await queryClient.fetchQuery({
        queryKey: ["sent-content", run.id],
        queryFn: () => fetchContent(run.id),
        staleTime: Infinity,
      });
      return {
        title,
        subject: run.subject,
        meta: new Date(run.created_at).toLocaleString("pt-BR"),
        text: content.content_text,
        html: content.content_html,
        warning: run.error,
      };
    }, "Não foi possível abrir o conteúdo do envio.");

  if (!adminPending && !isAdmin) return <Navigate to="/automacao-ia" replace />;

  const isPending = (key: DispatchKey) => toggle.isPending && toggle.variables?.key === key;
  // A chave acompanha o clique; se der erro, volta.
  const isOn = (key: DispatchKey, saved: boolean) => (isPending(key) ? !!toggle.variables?.enabled : saved);

  const configured = configuring === "daily" || configuring === "weekly" ? settingsOf(configuring) : null;

  return (
    <AppLayout>
      <div className="space-y-8">
        <div className="space-y-4">
          <PageHeader title="Configurações" description="Mensagens e e-mails que o SprintFlow manda sozinho." />
          <SectionNav items={settingsSections(!!isAdmin)} label="Configurações" />
        </div>

        {settingsPending ? (
          <Skeleton className="h-[300px] rounded-xl" />
        ) : (
          <Card className="min-w-0 overflow-hidden">
            <ul className="divide-y divide-border/70" aria-label="Disparos">
              {reportOrder.map((type) => {
                const s = settingsOf(type);
                if (!s) return null;
                const last = lastRuns?.get(type);
                return (
                  <DispatchRow
                    key={type}
                    icon={type === "daily" ? MessageCircle : Users}
                    title={reportMeta[type].title}
                    target={
                      type === "weekly"
                        ? "Grupo do WhatsApp"
                        : s.recipients.length
                          ? `WhatsApp de ${plural(s.recipients.length, "gestor", "gestores")}`
                          : "WhatsApp dos gestores"
                    }
                    next={nextLabel(s.weekdays, s.send_hour)}
                    enabled={isOn(type, s.enabled)}
                    problem={
                      s.enabled
                        ? (configProblem(s) ?? (last?.status === "failed" ? "O último envio falhou" : null))
                        : null
                    }
                    pending={isPending(type)}
                    onToggle={(v) => requestToggle(type, v)}
                    onConfigure={() => setConfiguring(type)}
                  >
                    {type === "weekly" && <WeeklyTextsEditor />}
                  </DispatchRow>
                );
              })}
              {ownerSettings && (
                <DispatchRow
                  icon={Mail}
                  title="Resumo para os donos"
                  target={
                    ownerProjects.length
                      ? `E-mail de ${plural(ownerProjects.length, "projeto", "projetos")}`
                      : "Nenhum projeto escolhido"
                  }
                  next={nextLabel(ownerSettings.weekdays, ownerSettings.send_hour)}
                  enabled={isOn("owners", ownerSettings.enabled)}
                  pending={isPending("owners")}
                  onToggle={(v) => requestToggle("owners", v)}
                  onConfigure={() => setConfiguring("owners")}
                />
              )}
              {noticeSettings && (
                <DispatchRow
                  icon={Bell}
                  title="E-mail dos avisos"
                  target="E-mail de cada pessoa"
                  next="na hora do aviso"
                  enabled={isOn("notices", noticeSettings.email_enabled)}
                  problem={
                    noticeSettings.email_enabled && !noticeSettings.webhook_url ? "Falta o webhook do n8n" : null
                  }
                  pending={isPending("notices")}
                  onToggle={(v) => requestToggle("notices", v)}
                  onConfigure={() => setConfiguring("notices")}
                />
              )}
            </ul>
          </Card>
        )}

        {isAdmin && (
          <SendHistory
            onOpenReport={(run) =>
              openRun(
                run,
                reportMeta[run.report_type as ReportType]?.title ?? "Mensagem personalizada",
                fetchReportRunContent,
              )
            }
            onOpenOwner={(run) =>
              openRun(run, `Resumo para os donos · ${run.project_name}`, fetchOwnerReportRunContent)
            }
          />
        )}
      </div>

      {configured && (
        <ReportSettingsDialog
          key={configured.report_type}
          settings={configured}
          onClose={() => setConfiguring(null)}
          onPreview={openPreview}
        >
          {configured.report_type === "weekly" && <WeeklyProjectsPicker projects={projects} />}
        </ReportSettingsDialog>
      )}
      {configuring === "owners" && ownerSettings && (
        <OwnerScheduleDialog settings={ownerSettings} projects={ownerProjects} onClose={() => setConfiguring(null)} />
      )}
      {configuring === "notices" && noticeSettings && (
        <NotificationEmailDialog settings={noticeSettings} onClose={() => setConfiguring(null)} />
      )}
      <ReportPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        loading={previewLoading}
        content={preview}
      />
    </AppLayout>
  );
}
