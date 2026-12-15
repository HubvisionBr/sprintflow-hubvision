import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportSettingsCard } from "@/components/metrics/ReportSettingsCard";
import { ReportRunsTable } from "@/components/metrics/ReportRunsTable";
import { WeeklyProjectsPicker, type ReportProject } from "@/components/metrics/WeeklyProjectsPicker";
import { WeeklyTextsEditor } from "@/components/metrics/WeeklyTextsEditor";
import { DispatchOverview } from "@/components/metrics/DispatchOverview";
import { OwnerReportsSection } from "@/components/metrics/OwnerReportsSection";
import { N8nSetupCard } from "@/components/metrics/N8nSetupCard";
import { NotificationEmailCard } from "@/components/metrics/NotificationEmailCard";
import { ReportPreviewDialog, type PreviewContent } from "@/components/metrics/ReportPreviewDialog";
import { notifyError } from "@/lib/errors";
import { settingsSections } from "@/lib/sections";
import {
  fetchLastRuns,
  fetchReportRunContent,
  invokeTeamReports,
  reportMeta,
  reportOrder,
  type ReportPreview,
  type ReportRunSummary,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";

/** Configurações → Disparos (só Admin): relatórios automáticos para o WhatsApp e e-mail dos avisos. */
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

  // Só o último envio de cada relatório; a lista completa é paginada no ReportRunsTable.
  const { data: lastRunByType = new Map<string, ReportRunSummary>() } = useQuery({
    queryKey: ["report-runs", "last"],
    queryFn: fetchLastRuns,
    enabled: !!isAdmin,
    staleTime: 30_000,
  });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewContent | null>(null);

  const openPreview = async (type: ReportType) => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const r = await invokeTeamReports<ReportPreview>({ mode: "preview", type });
      setPreview({
        title: `Pré-visualização · ${reportMeta[type].title}`,
        subject: r.subject,
        // O assunto do semanal já traz o período; não repete.
        meta: r.subject.includes(r.period.label) ? undefined : r.period.label,
        text: r.text,
        html: r.html,
        document: r.document ?? null,
        warning: r.warning,
      });
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, "Não foi possível gerar a pré-visualização.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const openRun = async (run: ReportRunSummary) => {
    setPreview(null);
    setPreviewLoading(true);
    setPreviewOpen(true);
    try {
      // Abrir de novo o mesmo envio não busca outra vez.
      const content = await queryClient.fetchQuery({
        queryKey: ["report-runs", "content", run.id],
        queryFn: () => fetchReportRunContent(run.id),
        staleTime: Infinity,
      });
      setPreview({
        title: reportMeta[run.report_type as ReportType]?.title ?? run.report_type,
        subject: run.subject,
        meta: new Date(run.created_at).toLocaleString("pt-BR"),
        text: content.content_text,
        html: content.content_html,
        warning: run.error,
      });
    } catch (e) {
      setPreviewOpen(false);
      notifyError(e, "Não foi possível abrir o conteúdo do envio.");
    } finally {
      setPreviewLoading(false);
    }
  };

  if (!adminPending && !isAdmin) return <Navigate to="/automacao-ia" replace />;

  const orderedSettings = [...settings].sort(
    (a, b) => reportOrder.indexOf(a.report_type as ReportType) - reportOrder.indexOf(b.report_type as ReportType)
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeader
            title="Configurações"
            description="Disparos automáticos para o WhatsApp e o e-mail dos avisos do sino."
          />
          <SectionNav items={settingsSections(!!isAdmin)} label="Configurações" />
        </div>

        {settingsPending ? (
          <div className="space-y-6">
            <div className="grid gap-3 md:grid-cols-3">
              <Skeleton className="h-[108px] rounded-xl" />
              <Skeleton className="h-[108px] rounded-xl" />
              <Skeleton className="h-[108px] rounded-xl" />
            </div>
            <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-[520px] rounded-xl" />
              <Skeleton className="h-[520px] rounded-xl" />
              <Skeleton className="hidden h-[520px] rounded-xl xl:block" />
            </div>
          </div>
        ) : orderedSettings.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            A configuração dos relatórios ainda não existe no banco. Aplique a migração <code>team_reports</code>.
          </Card>
        ) : (
          <>
            {/* 1. O que sai e quando: a resposta que se procura ao abrir a tela. */}
            <section aria-labelledby="disparos-agenda" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="disparos-agenda" className="font-display text-lg font-semibold tracking-tight">
                  Próximos disparos
                </h2>
                <p className="text-xs text-muted-foreground">Conferido de hora em hora · horário de Brasília</p>
              </div>
              <DispatchOverview settings={orderedSettings} lastRuns={lastRunByType} />
            </section>

            {/* 2. Configuração de cada disparo. */}
            <section aria-labelledby="disparos-config" className="space-y-3">
              <h2 id="disparos-config" className="font-display text-lg font-semibold tracking-tight">
                Configuração
              </h2>
              <div className="grid items-stretch gap-6 lg:grid-cols-2 xl:grid-cols-3">
                {orderedSettings.map((s) => (
                  <ReportSettingsCard
                    key={s.report_type}
                    settings={s}
                    onPreview={openPreview}
                    suggestedGroup={settings.find((x) => x.report_type === "weekly")?.whatsapp_target}
                  >
                    {s.report_type === "weekly" && (
                      <>
                        <WeeklyProjectsPicker projects={projects} />
                        <WeeklyTextsEditor />
                      </>
                    )}
                  </ReportSettingsCard>
                ))}
              </div>
            </section>
          </>
        )}

        {/* Resumo diário por e-mail para os donos dos projetos. */}
        {isAdmin && <OwnerReportsSection />}

        {/* 3. O que já saiu. */}
        {isAdmin && <ReportRunsTable onOpen={openRun} />}

        {/* E-mail dos avisos do sino (impedimentos e demandas). */}
        {isAdmin && <NotificationEmailCard />}

        {/* 4. Ajuda técnica, recolhida: só importa na hora de montar o n8n. */}
        {isAdmin && <N8nSetupCard />}
      </div>

      <ReportPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} loading={previewLoading} content={preview} />
    </AppLayout>
  );
}
